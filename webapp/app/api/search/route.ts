import { type NextRequest } from 'next/server';
import { searchEntries, countEntries, searchTSJ, countTSJ, getDb, isIdsTerm, restrictToNonRemarks, markRemarksOnly } from '@/lib/db';
import { expandQueryWithItaiji } from '@/lib/itaiji';

export async function GET(req: NextRequest) {
  const q      = req.nextUrl.searchParams.get('q') ?? '';
  const offset = parseInt(req.nextUrl.searchParams.get('offset') ?? '0', 10);
  const itaiji = req.nextUrl.searchParams.get('itaiji') === '1';
  const source = req.nextUrl.searchParams.get('source') ?? 'KRM';
  const isTSJ  = source === 'TSJ';
  // KRM のみ: 編者注（remarks）を検索対象に含めるか（既定は含めない）
  const withRemarks = req.nextUrl.searchParams.get('remarks') === '1';

  if (!q.trim()) return Response.json({ results: [], total_count: 0 });

  try {
    // KRM・TSJ 共通で異体字展開を適用
    let expandedTerms: string[] | null = null;
    let ftsQuery: string;
    let exactTerms: string[] = [];

    if (itaiji) {
      const db = getDb();
      expandedTerms = expandQueryWithItaiji(db, q);
      // KRM のみ: IDS 語は FTS から外し hanzi_entry 完全一致で引く（TSJ は従来どおり）
      if (!isTSJ) {
        exactTerms = expandedTerms.filter(isIdsTerm);
      }
      ftsQuery = expandedTerms
        .filter(c => isTSJ || !isIdsTerm(c))
        .map(c => `"${c.replace(/"/g, '""')}"`)
        .join(' OR ');
    } else {
      ftsQuery = `"${q.replace(/"/g, '""')}"`;
    }

    if (!isTSJ && !withRemarks) ftsQuery = restrictToNonRemarks(ftsQuery);

    // KRM は route で組み立てた ftsQuery をそのまま渡す
    // TSJ は expandedTerms を渡して db 側でクエリを組み立てる
    let results       = isTSJ ? searchTSJ(ftsQuery, expandedTerms, 50, offset) : searchEntries(ftsQuery, 50, offset, exactTerms);
    if (!isTSJ && withRemarks) results = markRemarksOnly(results, ftsQuery, exactTerms);
    const total_count = isTSJ ? countTSJ(ftsQuery, expandedTerms)              : countEntries(ftsQuery, exactTerms);
    return Response.json({ results, total_count });
  } catch (e: unknown) {
    // フレーズ検索失敗時は前方一致にフォールバック（itaiji 展開なし）
    try {
      const fallback    = q + '*';
      const fbQuery     = !isTSJ && !withRemarks ? restrictToNonRemarks(fallback) : fallback;
      let results       = isTSJ ? searchTSJ(fallback, null, 50, offset) : searchEntries(fbQuery, 50, offset);
      if (!isTSJ && withRemarks) results = markRemarksOnly(results, fallback);
      const total_count = isTSJ ? countTSJ(fallback, null)              : countEntries(fbQuery);
      return Response.json({ results, total_count });
    } catch {
      return Response.json({ error: String(e) }, { status: 500 });
    }
  }
}

import { type NextRequest } from 'next/server';
import type { SearchResult } from '@/lib/types';
import { searchEntries, countEntries, searchTSJ, countTSJ, searchKtbSyp, countKtbSyp, addAlsoIn,
         getDb, isIdsTerm, restrictToNonRemarks, markRemarksOnly } from '@/lib/db';
import { parseSource } from '@/lib/sources';
import { expandQueryWithItaiji } from '@/lib/itaiji';

export async function GET(req: NextRequest) {
  const q      = req.nextUrl.searchParams.get('q') ?? '';
  const offset = parseInt(req.nextUrl.searchParams.get('offset') ?? '0', 10);
  const itaiji = req.nextUrl.searchParams.get('itaiji') === '1';
  const source = parseSource(req.nextUrl.searchParams.get('source'));
  // KRM 以外（TSJ・KTB・SYP）は、expandedTerms を渡して db 側でクエリを組み立てる
  const isKRM  = source === 'KRM';
  const isOther  = !isKRM;
  // 辞書ごとの検索関数
  const searchOther = (q: string, terms: string[] | null, off: number): SearchResult[] =>
    source === 'TSJ' ? searchTSJ(q, terms, 50, off) : searchKtbSyp(source as 'KTB' | 'SYP', q, terms, 50, off);
  const countOther = (q: string, terms: string[] | null): number =>
    source === 'TSJ' ? countTSJ(q, terms) : countKtbSyp(source as 'KTB' | 'SYP', q, terms);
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
      if (!isOther) {
        exactTerms = expandedTerms.filter(isIdsTerm);
      }
      ftsQuery = expandedTerms
        .filter(c => isOther || !isIdsTerm(c))
        .map(c => `"${c.replace(/"/g, '""')}"`)
        .join(' OR ');
    } else {
      ftsQuery = `"${q.replace(/"/g, '""')}"`;
    }

    if (!isOther && !withRemarks) ftsQuery = restrictToNonRemarks(ftsQuery);

    // KRM は route で組み立てた ftsQuery をそのまま渡す
    // TSJ は expandedTerms を渡して db 側でクエリを組み立てる
    let results       = isOther ? searchOther(ftsQuery, expandedTerms, offset) : searchEntries(ftsQuery, 50, offset, exactTerms);
    if (!isOther && withRemarks) results = markRemarksOnly(results, ftsQuery, exactTerms);
    const total_count = isOther ? countOther(ftsQuery, expandedTerms)            : countEntries(ftsQuery, exactTerms);
    if (isKRM) results = addAlsoIn(results);
    return Response.json({ results, total_count });
  } catch (e: unknown) {
    // フレーズ検索失敗時は前方一致にフォールバック（itaiji 展開なし）
    try {
      const fallback    = q + '*';
      const fbQuery     = !isOther && !withRemarks ? restrictToNonRemarks(fallback) : fallback;
      let results       = isOther ? searchOther(fallback, null, offset) : searchEntries(fbQuery, 50, offset);
      if (isKRM) results = addAlsoIn(results);
      if (!isOther && withRemarks) results = markRemarksOnly(results, fallback);
      const total_count = isOther ? countOther(fallback, null)            : countEntries(fbQuery);
      return Response.json({ results, total_count });
    } catch {
      return Response.json({ error: String(e) }, { status: 500 });
    }
  }
}

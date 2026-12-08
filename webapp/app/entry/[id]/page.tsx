'use client';

import { use, useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { EntryDetail, TsjEntryDetail, KtbEntryDetail, SypEntryDetail, CrossRef } from '@/lib/types';
import { BADGE_CLASS, DICT_SHORT_LABELS, parseSource, ktbEntryTypeInfo, type Source } from '@/lib/sources';

type AnyEntry = EntryDetail | TsjEntryDetail | KtbEntryDetail | SypEntryDetail;

// ===== 他の辞書の同字項目（KRM の解読の参考）=====

function CrossRefPanel({ refs }: { refs: CrossRef[] }) {
  if (refs.length === 0) return null;
  const order: Source[] = ['KRM', 'TSJ', 'KTB', 'SYP'];
  const groups = order
    .map(src => ({ src, items: refs.filter(r => r.source_id === src) }))
    .filter(g => g.items.length > 0);
  return (
    <section className="mb-6">
      <h2 className="text-lg font-semibold mb-3 border-b border-gray-200 pb-1">
        他の字書の同字項目 ({refs.length} 件)
      </h2>
      <div className="space-y-3">
        {groups.map(({ src, items }) => (
          <div key={src}>
            <div className="text-xs text-gray-500 mb-1">
              <span className={`font-bold px-1.5 py-0.5 rounded mr-1 ${BADGE_CLASS[src]}`}>{src}</span>
              {DICT_SHORT_LABELS[src]}
            </div>
            <ul className="text-sm border border-gray-200 rounded divide-y divide-gray-100">
              {items.map(r => {
                const t = src === 'KTB' ? ktbEntryTypeInfo(r.entry_type) : null;
                return (
                  <li key={r.entry_id} className="px-3 py-1.5 flex items-baseline gap-2">
                    <Link href={`/entry/${r.entry_id}?source=${src}`} className="font-mono text-xs text-blue-600 hover:underline shrink-0">
                      {r.entry_id}
                    </Link>
                    <span className="font-bold">{r.hanzi_entry}</span>
                    {r.variant && <span className="text-xs text-gray-400 shrink-0">（異体字）</span>}
                    {t && <span title={t.long} className={`text-xs px-1 py-0.5 rounded shrink-0 ${t.cls}`}>{t.short}</span>}
                    <span className="text-gray-600 text-xs truncate">{r.snippet}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

// ===== KRM detail view =====

function KrmEntryView({ entry }: { entry: EntryDetail }) {
  return (
    <>
      <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
        <div className="flex items-start gap-4 mb-4">
          <div>
            <span className="text-4xl font-bold">{entry.hanzi_entry}</span>
            {entry.original_entry && entry.original_entry !== '〇' && (
              <span className="ml-3 text-xl text-gray-500">（原字形: {entry.original_entry}）</span>
            )}
          </div>
          <div className="ml-auto text-right">
            <span className="text-xs font-mono text-gray-500 block">{entry.entry_id}</span>
            <span className="inline-block mt-1 text-xs font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700">
              {entry.source_id}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <div>
            <dt className="text-gray-500 text-xs">巻名</dt>
            <dd className="font-medium">{entry.volume_name}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">部首</dt>
            <dd className="font-medium">{entry.radical_name}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">巻・部首インデックス</dt>
            <dd className="font-mono text-xs">{entry.volume_radical_index}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">漢字 ID</dt>
            <dd className="font-mono text-xs">{entry.hanzi_id}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">風間書房所在</dt>
            <dd className="font-mono text-xs">{entry.kazama_location}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">天理図書館所在</dt>
            <dd className="font-mono text-xs">{entry.tenri_location}</dd>
          </div>
        </dl>

        {entry.definition && (
          <div className="mt-4">
            <dt className="text-gray-500 text-xs mb-1">全定義文</dt>
            <dd className="bg-gray-50 rounded p-3 text-sm leading-relaxed break-all">
              {entry.definition}
            </dd>
          </div>
        )}

        {entry.ndl_url && (
          <div className="mt-4">
            <a
              href={entry.ndl_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block bg-green-600 text-white text-sm px-4 py-2 rounded hover:bg-green-700 transition-colors"
            >
              国立国会図書館デジタルコレクション で見る →
            </a>
          </div>
        )}
      </div>

      {entry.notes.length > 0 && (
        <section className="mb-6">
          <h2 className="text-lg font-semibold mb-3 border-b border-gray-200 pb-1">
            注記一覧 ({entry.notes.length} 件)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-gray-200 rounded overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-32">連番 ID</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-28">注記種別</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200">定義要素</th>
                </tr>
              </thead>
              <tbody>
                {entry.notes.map((n, i) => (
                  <tr key={n.definition_seq_id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-3 py-2 border-b border-gray-100 font-mono text-xs text-gray-500">
                      {n.definition_seq_id}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs">
                      <span className="inline-block bg-blue-100 text-blue-800 rounded px-1 py-0.5">
                        {n.definition_type_name}
                      </span>
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100">
                      <div className="break-all leading-relaxed">{n.definition_elements}</div>
                      {n.remarks && (
                        <details className="mt-1.5">
                          <summary className="text-xs text-gray-400 cursor-pointer select-none hover:text-gray-600 list-none flex items-center gap-1 w-fit">
                            <span className="inline-block bg-gray-200 text-gray-500 rounded px-1 py-0.5 text-xs font-medium">編者注</span>
                            <span className="text-gray-300 text-xs">▶ 展開</span>
                          </summary>
                          <div className="mt-1 px-2 py-1.5 bg-gray-100 rounded text-xs text-gray-600 leading-relaxed break-all">
                            {n.remarks}
                          </div>
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {entry.wakunList.length > 0 && (
        <section className="mb-6">
          <h2 className="text-lg font-semibold mb-3 border-b border-gray-200 pb-1">
            和訓一覧 ({entry.wakunList.length} 件)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-gray-200 rounded overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-32">ID</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-32">和訓形</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200">和訓要素</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-24">標準漢字</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-24">JK リンク</th>
                </tr>
              </thead>
              <tbody>
                {entry.wakunList.map((w, i) => (
                  <tr key={w.wakun_id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-3 py-2 border-b border-gray-100 font-mono text-xs text-gray-500">
                      {w.wakun_id}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 font-medium">
                      {w.wakun_form}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs break-all">
                      {w.wakun_elements}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs">
                      {w.wakun_standard_hanzi}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs">
                      {w.japan_knowledge_id && w.japan_knowledge_id !== 'null' ? (
                        <a
                          href={`https://japanknowledge-com.ezoris.lib.hokudai.ac.jp/lib/display/?lid=${w.japan_knowledge_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:underline"
                        >
                          JK
                        </a>
                      ) : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <CrossRefPanel refs={entry.crossRefs} />
    </>
  );
}

// ===== TSJ detail view =====

function TsjEntryView({ entry }: { entry: TsjEntryDetail }) {
  return (
    <>
      <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
        <div className="flex items-start gap-4 mb-4">
          <div>
            <span className="text-4xl font-bold">{entry.hanzi_entry}</span>
            {entry.Entry_original && entry.Entry_original !== '〇' && (
              <span className="ml-3 text-xl text-gray-500">（原字形: {entry.Entry_original}）</span>
            )}
          </div>
          <div className="ml-auto text-right">
            <span className="text-xs font-mono text-gray-500 block">{entry.entry_id}</span>
            <span className="inline-block mt-1 text-xs font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">
              {entry.source_id}
            </span>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <div>
            <dt className="text-gray-500 text-xs">巻・部首</dt>
            <dd className="font-medium">{entry.volume_name}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">部首名</dt>
            <dd className="font-medium">{entry.radical_name}</dd>
          </div>
          <div>
            <dt className="text-gray-500 text-xs">グループ ID</dt>
            <dd className="font-mono text-xs">{entry.SJ2ID}</dd>
          </div>
          {entry.SJ_Rinsen && (
            <div>
              <dt className="text-gray-500 text-xs">臨川書店本所在</dt>
              <dd className="font-mono text-xs">{entry.SJ_Rinsen}</dd>
            </div>
          )}
        </dl>

        <div className="mt-4 flex flex-wrap gap-2">
          {entry.ndl_url && (
            <a
              href={entry.ndl_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block bg-green-600 text-white text-sm px-4 py-2 rounded hover:bg-green-700 transition-colors"
            >
              国立国会図書館デジタルコレクション で見る →
            </a>
          )}
          {entry.nijl_url && (
            <a
              href={entry.nijl_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block bg-teal-600 text-white text-sm px-4 py-2 rounded hover:bg-teal-700 transition-colors"
            >
              国文学研究資料館（書陵部） で見る →
            </a>
          )}
        </div>
      </div>

      {entry.definitions.length > 0 && (
        <section className="mb-6">
          <h2 className="text-lg font-semibold mb-3 border-b border-gray-200 pb-1">
            注文一覧 ({entry.definitions.length} 件)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-gray-200 rounded overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-28">グループ ID</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-24">字形</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200">注文</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-32">注記</th>
                </tr>
              </thead>
              <tbody>
                {entry.definitions.map((d, i) => (
                  <tr key={`${d.TSJ2ID}-${i}`} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-3 py-2 border-b border-gray-100 font-mono text-xs text-gray-500">
                      {d.TSJ2ID}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 font-medium break-all">
                      {d.Entry_word ?? ''}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 break-all leading-relaxed">
                      {d.SJ_def ?? ''}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs text-gray-500 break-all">
                      {d.SJ_remarks ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {entry.wakunList.length > 0 && (
        <section className="mb-6">
          <h2 className="text-lg font-semibold mb-3 border-b border-gray-200 pb-1">
            和訓一覧 ({entry.wakunList.length} 件)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-gray-200 rounded overflow-hidden">
              <thead className="bg-gray-50">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-28">ID</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-28">和訓（ひらがな）</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-32">読み（漢仮名）</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200">万葉仮名</th>
                  <th className="text-left px-3 py-2 font-semibold border-b border-gray-200 w-20">字種</th>
                </tr>
              </thead>
              <tbody>
                {entry.wakunList.map((w, i) => (
                  <tr key={w.sj_w_id} className={i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                    <td className="px-3 py-2 border-b border-gray-100 font-mono text-xs text-gray-500">
                      {w.sj_w_id}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 font-medium">
                      {w.reading_historical_kana ?? ''}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs">
                      {w.reading_kana_kanji ?? ''}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs break-all">
                      {w.def_manyogana ?? ''}
                    </td>
                    <td className="px-3 py-2 border-b border-gray-100 text-xs text-gray-500">
                      {w.entry_type ?? ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <CrossRefPanel refs={entry.crossRefs} />
    </>
  );
}

// ===== KTB detail view =====

function SimpleHeader({ entry, badge, subtitle }: {
  entry: { entry_id: string; hanzi_entry: string; source_id: Source };
  badge?: React.ReactNode;
  subtitle?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-4 mb-4">
      <div>
        <span className="text-4xl font-bold">{entry.hanzi_entry}</span>
        {subtitle}
        {badge && <div className="mt-2">{badge}</div>}
      </div>
      <div className="ml-auto text-right">
        <span className="text-xs font-mono text-gray-500 block">{entry.entry_id}</span>
        <span className={`inline-block mt-1 text-xs font-bold px-1.5 py-0.5 rounded ${BADGE_CLASS[entry.source_id]}`}>
          {entry.source_id}
        </span>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gray-500 text-xs">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function KtbEntryView({ entry }: { entry: KtbEntryDetail }) {
  const t = ktbEntryTypeInfo(entry.entry_type);
  return (
    <>
      <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
        <SimpleHeader
          entry={entry}
          badge={t && <span title={t.long} className={`text-xs px-1.5 py-0.5 rounded ${t.cls}`}>{t.long}</span>}
        />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <Field label="巻・部首">{entry.volume_name}</Field>
          <Field label="部首名">{entry.radical_name}</Field>
          {entry.entry_diff && <Field label="他の翻字との異同">{entry.entry_diff}</Field>}
          {entry.Lv_page && <Field label="篆隸萬象名義校釋（呂）頁">{entry.Lv_page}</Field>}
          {entry.Zang_page && <Field label="中古漢字流変（臧）頁">{entry.Zang_page}</Field>}
        </dl>
        <div className="mt-4">
          <dt className="text-gray-500 text-xs mb-1">定義文</dt>
          <dd className="text-base leading-relaxed break-all">{entry.definition ?? ''}</dd>
        </div>
        {entry.remarks && (
          <div className="mt-3">
            <dt className="text-gray-500 text-xs mb-1">編者注</dt>
            <dd className="text-sm text-gray-600 break-all">{entry.remarks}</dd>
          </div>
        )}
        {entry.syp && (
          <div className="mt-4 text-sm">
            <span className="text-gray-500 text-xs mr-2">対応する宋本玉篇</span>
            <Link href={`/entry/${entry.syp.entry_id}?source=SYP`} className="text-blue-600 hover:underline font-mono text-xs">
              {entry.syp.entry_id}
            </Link>
            <span className="ml-2 font-bold">{entry.syp.hanzi_entry}</span>
            <span className="ml-2 text-xs text-gray-500">{entry.syp.snippet}</span>
          </div>
        )}
      </div>
      <CrossRefPanel refs={entry.crossRefs} />
    </>
  );
}

// ===== SYP detail view =====

function SypEntryView({ entry }: { entry: SypEntryDetail }) {
  return (
    <>
      <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
        <SimpleHeader
          entry={entry}
          subtitle={entry.Entry_original && (
            <span className="ml-3 text-xl text-gray-500">（原字形: {entry.Entry_original}）</span>
          )}
        />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          <Field label="巻・部首">{entry.volume_name}</Field>
          <Field label="部首名">{entry.radical_name}</Field>
          {entry.Zang_page && <Field label="中古漢字流変（臧）頁">{entry.Zang_page}</Field>}
          {entry.KSY_diff && <Field label="宮内庁書陵部本との異同">{entry.KSY_diff}</Field>}
        </dl>
        <div className="mt-4">
          <dt className="text-gray-500 text-xs mb-1">定義文</dt>
          <dd className="text-base leading-relaxed break-all">{entry.definition ?? ''}</dd>
        </div>
        {entry.remarks && (
          <div className="mt-3">
            <dt className="text-gray-500 text-xs mb-1">編者注</dt>
            <dd className="text-sm text-gray-600 break-all">{entry.remarks}</dd>
          </div>
        )}
        {entry.ktb.length > 0 && (
          <div className="mt-4 text-sm">
            <span className="text-gray-500 text-xs mr-2">対応する篆隷万象名義</span>
            {entry.ktb.map(k => {
              const t = ktbEntryTypeInfo(k.entry_type);
              return (
                <span key={k.entry_id} className="mr-3 whitespace-nowrap">
                  <Link href={`/entry/${k.entry_id}?source=KTB`} className="text-blue-600 hover:underline font-mono text-xs">
                    {k.entry_id}
                  </Link>
                  <span className="ml-1 font-bold">{k.hanzi_entry}</span>
                  {t && <span title={t.long} className={`ml-1 text-xs px-1 py-0.5 rounded ${t.cls}`}>{t.short}</span>}
                </span>
              );
            })}
          </div>
        )}
      </div>
      <CrossRefPanel refs={entry.crossRefs} />
    </>
  );
}

// ===== Inner page with useSearchParams =====

function EntryDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const searchParams = useSearchParams();
  const source = parseSource(searchParams.get('source'));

  const [entry, setEntry] = useState<AnyEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/entry/${encodeURIComponent(id)}?source=${source}`)
      .then(async (res) => {
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error ?? 'Not found');
        }
        return res.json();
      })
      .then((data: AnyEntry) => {
        setEntry(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      });
  }, [id, source]);

  if (loading) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-gray-500">読み込み中...</p>
      </main>
    );
  }

  if (error || !entry) {
    return (
      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-red-50 border border-red-300 text-red-700 rounded px-4 py-3 mb-4">
          エラー: {error ?? '項目が見つかりませんでした'}
        </div>
        <Link href={`/?source=${source}`} className="text-blue-600 hover:underline">
          ← 検索に戻る
        </Link>
      </main>
    );
  }

  return (
    <main className="max-w-4xl mx-auto px-4 py-8">
      <div className="mb-4">
        <Link href={`/?source=${source}`} className="text-blue-600 hover:underline text-sm">
          ← 検索に戻る
        </Link>
      </div>

      {entry.source_id === 'TSJ' ? <TsjEntryView entry={entry} />
        : entry.source_id === 'KTB' ? <KtbEntryView entry={entry} />
        : entry.source_id === 'SYP' ? <SypEntryView entry={entry} />
        : <KrmEntryView entry={entry} />}
    </main>
  );
}

export default function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={
      <main className="max-w-4xl mx-auto px-4 py-8">
        <p className="text-gray-500">読み込み中...</p>
      </main>
    }>
      <EntryDetailPage params={params} />
    </Suspense>
  );
}

// 辞書（source）の定義。クライアント・サーバー両方から import する（DB には依存しない）。
// 新しい辞書を足すときは、まずここに登録する。

export const SOURCES = ['KRM', 'TSJ', 'KTB', 'SYP'] as const;
export type Source = (typeof SOURCES)[number];

export const DICT_LABELS: Record<Source, string> = {
  KRM: '類聚名義抄（KRM）',
  TSJ: '新撰字鏡（TSJ）',
  KTB: '篆隷万象名義（KTB）',
  SYP: '宋本玉篇（SYP）',
};

// 辞書選択タブ用の短い表記
export const DICT_SHORT_LABELS: Record<Source, string> = {
  KRM: '類聚名義抄',
  TSJ: '新撰字鏡',
  KTB: '篆隷万象名義',
  SYP: '宋本玉篇',
};

export const BADGE_CLASS: Record<Source, string> = {
  KRM: 'bg-blue-100 text-blue-700',
  TSJ: 'bg-amber-100 text-amber-700',
  KTB: 'bg-purple-100 text-purple-700',
  SYP: 'bg-rose-100 text-rose-700',
};

export function parseSource(v: string | null | undefined): Source {
  return (SOURCES as readonly string[]).includes(v ?? '') ? (v as Source) : 'KRM';
}

// KTB の Entry_type（HDIC/KTB.tsv ヘッダーの凡例に基づく）
// short: 結果一覧のバッジ、long: ツールチップ・詳細ページ
export const KTB_ENTRY_TYPES: Record<string, { short: string; long: string; cls: string }> = {
  'Regular':           { short: '隸書',     long: '隸書掲出字（Regular）',                 cls: 'bg-gray-100 text-gray-600' },
  'Regular_seal':      { short: '隸書+篆書', long: '隸書掲出字、篆書併存（Regular_seal）',   cls: 'bg-indigo-100 text-indigo-700' },
  'Embedded_clerical': { short: '埋字(隸)',  long: '埋字、隸書字体（Embedded_clerical）',    cls: 'bg-teal-100 text-teal-700' },
  'Embedded_seal':     { short: '埋字(篆)',  long: '埋字、篆書字体（Embedded_seal）',        cls: 'bg-teal-100 text-teal-700' },
  'Embedded-omitted':  { short: '埋字(脱)',  long: '埋字、脱落（Embedded-omitted）',         cls: 'bg-orange-100 text-orange-700' },
  'Omitted':           { short: '脱字',     long: '脱字、項目全体が脱落（Omitted）',         cls: 'bg-orange-100 text-orange-700' },
  'Omitted_regular':   { short: '脱字(隸)',  long: '脱字、隸書掲出字が脱落（Omitted_regular）', cls: 'bg-orange-100 text-orange-700' },
  'Songben-Yupian':    { short: '玉篇由来',  long: '宋本玉篇で増補された異体字（Songben-Yupian）', cls: 'bg-rose-100 text-rose-700' },
};

// 凡例に説明のない Entry_type（Regular-Omitted など）は、コードをそのまま表示する
export function ktbEntryTypeInfo(t: string | null | undefined): { short: string; long: string; cls: string } | null {
  if (!t) return null;
  return KTB_ENTRY_TYPES[t] ?? { short: t, long: `${t}（HDIC の凡例に説明なし）`, cls: 'bg-gray-100 text-gray-600' };
}

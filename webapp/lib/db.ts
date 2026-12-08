import Database from 'better-sqlite3';
import path from 'path';
import type { SearchResult, EntryDetail, Entry, Note, Wakun,
              TsjEntryDetail, TsjDefinition, TsjWakun,
              KtbEntryDetail, SypEntryDetail, CrossRef } from './types';
import type { Source } from './sources';

const APP_DB_PATH = path.join(process.cwd(), 'data', 'krm_app.db');

let _db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!_db) {
    _db = new Database(APP_DB_PATH, { readonly: false });
    _db.pragma('journal_mode = WAL');
    _db.pragma('foreign_keys = ON');
  }
  return _db;
}

// IDS 記号（U+2FF0–2FFF）や ■〓 を含む語は unicode61 で区切り文字扱いとなり、
// FTS フレーズ検索では構成字だけに化けてノイズが増える。そのため hanzi_entry の完全一致で引く。
export function isIdsTerm(t: string): boolean {
  return /[\u2FF0-\u2FFF\u25A0\u3013]/.test(t);
}

// remarks 以外の FTS 列。remarks を検索対象に含めないときの列フィルタに使う
const NON_REMARKS_COLS = '{hanzi_entry definition wakun_forms wakun_hanzi}';

export function restrictToNonRemarks(q: string): string {
  return q ? `${NON_REMARKS_COLS}: (${q})` : q;
}

// remarks 込みで検索したとき、remarks だけにヒットした見出しに remarks_only を付ける
// （remarks 以外の列、または hanzi_entry 完全一致でもヒットする見出しは付けない）
export function markRemarksOnly(
  results: SearchResult[],
  query: string,
  exactTerms: string[] = []
): SearchResult[] {
  if (results.length === 0 || !query) return results;
  const db = getDb();
  const ids = results.map(r => r.entry_id);
  const ph = ids.map(() => '?').join(',');
  const hit = new Set(
    (db.prepare(
      `SELECT entry_id FROM krm_fts WHERE krm_fts MATCH ? AND entry_id IN (${ph})`
    ).all(restrictToNonRemarks(query), ...ids) as { entry_id: string }[]).map(r => r.entry_id)
  );
  const exact = new Set(exactTerms);
  return results.map(r => ({
    ...r,
    remarks_only: !hit.has(r.entry_id) && !exact.has(r.hanzi_entry),
  }));
}

function exactClause(exact: string[]): string {
  return exact.map(() => '?').join(',');
}

export function searchEntries(query: string, limit = 50, offset = 0, exactTerms: string[] = []): SearchResult[] {
  const db = getDb();
  if (exactTerms.length > 0) {
    const where = query
      ? `m.entry_id IN (SELECT entry_id FROM krm_fts WHERE krm_fts MATCH ?) OR m.hanzi_entry IN (${exactClause(exactTerms)})`
      : `m.hanzi_entry IN (${exactClause(exactTerms)})`;
    const params: (string | number)[] = query ? [query, ...exactTerms] : [...exactTerms];
    return db.prepare(`
      SELECT m.entry_id, m.hanzi_entry, m.volume_name, m.radical_name, m.kazama_location,
             substr(m.definition, 1, 80) as definition_snippet,
             'KRM' as source_id
      FROM krm_main m
      WHERE ${where}
      ORDER BY m.entry_id
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset) as SearchResult[];
  }
  // FTS5 search
  const stmt = db.prepare(`
    SELECT m.entry_id, m.hanzi_entry, m.volume_name, m.radical_name, m.kazama_location,
           substr(m.definition, 1, 80) as definition_snippet,
           'KRM' as source_id
    FROM krm_fts f
    JOIN krm_main m ON f.entry_id = m.entry_id
    WHERE krm_fts MATCH ?
    ORDER BY rank
    LIMIT ? OFFSET ?
  `);
  return stmt.all(query, limit, offset) as SearchResult[];
}

// expandedTerms が非 null のとき各文字を OR 結合した FTS5 クエリを生成する
// null のときは ftsQuery をそのまま使う（フレーズ検索・前方一致フォールバック共通）
function resolveTsjFtsQuery(ftsQuery: string, expandedTerms: string[] | null): string {
  if (expandedTerms) {
    return expandedTerms.map(t => `"${t.replace(/"/g, '""')}"`).join(' OR ');
  }
  return ftsQuery;
}

export function searchTSJ(
  ftsQuery: string,
  expandedTerms: string[] | null,
  limit = 50,
  offset = 0
): SearchResult[] {
  const db = getDb();
  const q = resolveTsjFtsQuery(ftsQuery, expandedTerms);
  const stmt = db.prepare(`
    SELECT
      e.SJID            AS entry_id,
      e.Entry           AS hanzi_entry,
      e.SJ_vol_radical  AS volume_name,
      e.SJ_radical      AS radical_name,
      (SELECT substr(SJ_def, 1, 80) FROM tsj_definitions WHERE TSJ2ID = e.SJ2ID LIMIT 1)
                        AS definition_snippet,
      'TSJ'             AS source_id
    FROM tsj_fts f
    JOIN tsj_entries e ON f.sjid = e.SJID
    WHERE tsj_fts MATCH ?
    ORDER BY rank
    LIMIT ? OFFSET ?
  `);
  return stmt.all(q, limit, offset) as SearchResult[];
}

export function countTSJ(ftsQuery: string, expandedTerms: string[] | null): number {
  const db = getDb();
  const q = resolveTsjFtsQuery(ftsQuery, expandedTerms);
  const row = db.prepare(
    `SELECT COUNT(*) as cnt FROM tsj_fts WHERE tsj_fts MATCH ?`
  ).get(q) as { cnt: number };
  return row.cnt;
}

// ===== KTB / SYP 検索（TSJ と同じく expandedTerms を OR 結合して FTS5 に渡す）=====

const OTHER_SEARCH: Record<'KTB' | 'SYP', { fts: string; sql: string }> = {
  KTB: {
    fts: 'ktb_fts',
    sql: `
      SELECT e.TBID AS entry_id, e.Entry AS hanzi_entry,
             e.TB_vol_radical AS volume_name, e.TB_radical AS radical_name,
             substr(e.TB_def, 1, 80) AS definition_snippet,
             'KTB' AS source_id, e.Entry_type AS entry_type
      FROM ktb_fts f JOIN ktb_entries e ON f.id = e.TBID
      WHERE ktb_fts MATCH ?
      ORDER BY bm25(ktb_fts, 0.0, 10.0, 1.0) LIMIT ? OFFSET ?`,
  },
  SYP: {
    fts: 'syp_fts',
    sql: `
      SELECT e.SYID AS entry_id, e.Entry AS hanzi_entry,
             e.SY_vol_radical AS volume_name, e.SY_radical AS radical_name,
             substr(e.SY_def, 1, 80) AS definition_snippet,
             'SYP' AS source_id
      FROM syp_fts f JOIN syp_entries e ON f.id = e.SYID
      WHERE syp_fts MATCH ?
      ORDER BY bm25(syp_fts, 0.0, 10.0, 1.0) LIMIT ? OFFSET ?`,
  },
};

// KTB・SYP の FTS は1字ずつ空白で区切って登録してある（scripts/setup-db.ts）。
// 検索語も1字ずつ区切ったフレーズにして、定義文中の部分一致を可能にする。
export function spaceChars(t: string): string {
  return Array.from(t).filter(c => !/\s/.test(c)).join(' ');
}

function buildSpacedQuery(ftsQuery: string, expandedTerms: string[] | null): string {
  const phrase = (t: string) => `"${spaceChars(t).replace(/"/g, '""')}"`;
  if (expandedTerms) return expandedTerms.map(phrase).join(' OR ');
  const m = /^"([\s\S]*)"$/.exec(ftsQuery);
  const raw = m ? m[1].replace(/""/g, '"') : ftsQuery.replace(/\*$/, '');
  return phrase(raw);
}

export function searchKtbSyp(
  source: 'KTB' | 'SYP',
  ftsQuery: string,
  expandedTerms: string[] | null,
  limit = 50,
  offset = 0
): SearchResult[] {
  const q = buildSpacedQuery(ftsQuery, expandedTerms);
  return getDb().prepare(OTHER_SEARCH[source].sql).all(q, limit, offset) as SearchResult[];
}

export function countKtbSyp(
  source: 'KTB' | 'SYP',
  ftsQuery: string,
  expandedTerms: string[] | null
): number {
  const q = buildSpacedQuery(ftsQuery, expandedTerms);
  const t = OTHER_SEARCH[source].fts;
  const row = getDb().prepare(`SELECT COUNT(*) as cnt FROM ${t} WHERE ${t} MATCH ?`).get(q) as { cnt: number };
  return row.cnt;
}

// ===== 辞書間の相互参照（見出し字の一致）=====

const ENTRY_TABLES: Record<Exclude<Source, 'KRM'>, { table: string; idCol: string; defCol: string | null; typeCol: string | null }> = {
  TSJ: { table: 'tsj_entries', idCol: 'SJID', defCol: null,    typeCol: null },
  KTB: { table: 'ktb_entries', idCol: 'TBID', defCol: 'TB_def', typeCol: 'Entry_type' },
  SYP: { table: 'syp_entries', idCol: 'SYID', defCol: 'SY_def', typeCol: null },
};

// KRM の結果一覧用: 各見出し字が、他のどの辞書に同じ字で載っているか（完全一致のみ・軽量）
export function addAlsoIn(results: SearchResult[]): SearchResult[] {
  if (results.length === 0) return results;
  const db = getDb();
  const heads = [...new Set(results.map(r => r.hanzi_entry))];
  const ph = heads.map(() => '?').join(',');
  const found: Record<string, Set<string>> = {};
  for (const [src, t] of Object.entries(ENTRY_TABLES)) {
    const rows = db.prepare(`SELECT DISTINCT Entry FROM ${t.table} WHERE Entry IN (${ph})`).all(...heads) as { Entry: string }[];
    found[src] = new Set(rows.map(r => r.Entry));
  }
  return results.map(r => ({
    ...r,
    also_in: (Object.keys(ENTRY_TABLES) as Source[]).filter(src => found[src]?.has(r.hanzi_entry)),
  }));
}

// 見出し字と、同じ異体字グループの字について、自分以外の辞書の項目を集める
export function getCrossRefs(hanzi: string, selfSource: Source, selfId: string, perSource = 12): CrossRef[] {
  if (!hanzi) return [];
  const db = getDb();
  // 異体字グループ（見出し全体が1字のときだけ展開する。IDS・複字は完全一致のみ）
  let variants = [hanzi];
  if ([...hanzi].length === 1) {
    try {
      const g = db.prepare(`SELECT group_id FROM itaiji_groups WHERE char = ? LIMIT 1`).get(hanzi) as { group_id: string } | undefined;
      if (g) {
        const m = db.prepare(`SELECT char FROM itaiji_groups WHERE group_id = ?`).all(g.group_id) as { char: string }[];
        variants = [hanzi, ...m.map(x => x.char).filter(c => c !== hanzi)];
      }
    } catch { /* itaiji_groups がない環境では完全一致のみ */ }
  }
  const ph = variants.map(() => '?').join(',');
  const out: CrossRef[] = [];

  // KRM
  if (selfSource !== 'KRM') {
    const rows = db.prepare(
      `SELECT entry_id, hanzi_entry, substr(definition,1,80) AS snippet FROM krm_main
       WHERE hanzi_entry IN (${ph}) ORDER BY (hanzi_entry = ?) DESC, entry_id LIMIT ?`
    ).all(...variants, hanzi, perSource) as { entry_id: string; hanzi_entry: string; snippet: string }[];
    for (const r of rows) out.push({ source_id: 'KRM', entry_id: r.entry_id, hanzi_entry: r.hanzi_entry, variant: r.hanzi_entry !== hanzi, snippet: r.snippet ?? '' });
  }
  for (const [src, t] of Object.entries(ENTRY_TABLES) as [Exclude<Source, 'KRM'>, typeof ENTRY_TABLES['TSJ']][]) {
    const defSel = t.defCol ? `substr("${t.defCol}",1,80)` : `''`;
    const typeSel = t.typeCol ? `"${t.typeCol}"` : `NULL`;
    const rows = db.prepare(
      `SELECT ${t.idCol} AS id, Entry AS head, ${defSel} AS snippet, ${typeSel} AS etype FROM ${t.table}
       WHERE Entry IN (${ph}) ORDER BY (Entry = ?) DESC, ${t.idCol} LIMIT ?`
    ).all(...variants, hanzi, perSource + 1) as { id: string; head: string; snippet: string | null; etype: string | null }[];
    let n = 0;
    for (const r of rows) {
      if (src === selfSource && r.id === selfId) continue;
      if (n++ >= perSource) break;
      out.push({ source_id: src, entry_id: r.id, hanzi_entry: r.head, variant: r.head !== hanzi, entry_type: r.etype, snippet: r.snippet ?? '' });
    }
  }
  return out;
}

export function getKtbEntry(tbid: string): KtbEntryDetail | null {
  const db = getDb();
  const e = db.prepare(`SELECT * FROM ktb_entries WHERE TBID = ?`).get(tbid) as Record<string, string | null> | undefined;
  if (!e) return null;
  const syp = e.SYID
    ? db.prepare(`SELECT SYID, Entry, substr(SY_def,1,80) AS snippet FROM syp_entries WHERE SYID = ?`).get(e.SYID) as { SYID: string; Entry: string; snippet: string | null } | undefined
    : undefined;
  return {
    source_id: 'KTB',
    entry_id: e.TBID ?? tbid,
    hanzi_entry: e.Entry ?? '',
    volume_name: e.TB_vol_radical ?? '',
    radical_name: e.TB_radical ?? '',
    entry_type: e.Entry_type ?? null,
    entry_diff: e.Entry_diff ?? null,
    definition: e.TB_def ?? null,
    remarks: e.TB_remarks ?? null,
    syp: syp ? { entry_id: syp.SYID, hanzi_entry: syp.Entry, snippet: syp.snippet ?? '' } : null,
    Lv_page: e.Lv_page ?? null,
    Zang_page: e.Zang_page ?? null,
    crossRefs: getCrossRefs(e.Entry ?? '', 'KTB', tbid),
  };
}

export function getSypEntry(syid: string): SypEntryDetail | null {
  const db = getDb();
  const e = db.prepare(`SELECT * FROM syp_entries WHERE SYID = ?`).get(syid) as Record<string, string | null> | undefined;
  if (!e) return null;
  const ktb = db.prepare(`SELECT TBID, Entry, Entry_type FROM ktb_entries WHERE SYID = ? ORDER BY TBID`).all(syid) as { TBID: string; Entry: string; Entry_type: string | null }[];
  return {
    source_id: 'SYP',
    entry_id: e.SYID ?? syid,
    hanzi_entry: e.Entry ?? '',
    volume_name: e.SY_vol_radical ?? '',
    radical_name: e.SY_radical ?? '',
    Entry_original: e.Entry_original ?? null,
    definition: e.SY_def ?? null,
    remarks: e.SY_remarks ?? null,
    KSY_diff: e.KSY_diff ?? null,
    Zang_page: e.Zang_page ?? null,
    ktb: ktb.map(k => ({ entry_id: k.TBID, hanzi_entry: k.Entry, entry_type: k.Entry_type })),
    crossRefs: getCrossRefs(e.Entry ?? '', 'SYP', syid),
  };
}

export function countEntries(query: string, exactTerms: string[] = []): number {
  const db = getDb();
  if (exactTerms.length > 0) {
    const where = query
      ? `m.entry_id IN (SELECT entry_id FROM krm_fts WHERE krm_fts MATCH ?) OR m.hanzi_entry IN (${exactClause(exactTerms)})`
      : `m.hanzi_entry IN (${exactClause(exactTerms)})`;
    const params: string[] = query ? [query, ...exactTerms] : [...exactTerms];
    const row = db.prepare(`SELECT COUNT(*) as cnt FROM krm_main m WHERE ${where}`).get(...params) as { cnt: number };
    return row.cnt;
  }
  const row = db.prepare(
    `SELECT COUNT(*) as cnt FROM krm_fts WHERE krm_fts MATCH ?`
  ).get(query) as { cnt: number };
  return row.cnt;
}

export function getEntry(entryId: string): EntryDetail | null {
  const db = getDb();
  const entry = db.prepare(`
    SELECT *, 'KRM' as source_id FROM krm_main WHERE entry_id = ?
  `).get(entryId) as Entry | undefined;
  if (!entry) return null;

  const notes = db.prepare(`
    SELECT definition_seq_id, definition_elements, definition_type_code,
           definition_type_name, remarks
    FROM krm_notes WHERE entry_id = ? ORDER BY definition_seq_id
  `).all(entryId) as Note[];

  const wakunList = db.prepare(`
    SELECT w.wakun_id, w.wakun_elements, w.wakun_form, w.wakun_standard_hanzi,
           w.wakun_variant_in_hanzi, w.japan_knowledge_id
    FROM krm_wakun w
    JOIN krm_notes n ON w.definition_seq_id = n.definition_seq_id
    WHERE n.entry_id = ?
  `).all(entryId) as Wakun[];

  // NDL: look up by volume name and kazama page number
  // kazama_location format: K + vol(2) + page(3) + ...
  const kLoc = entry.kazama_location; // e.g. K01001310
  let ndl_url: string | null = null;
  if (kLoc && kLoc.length >= 6) {
    const page = parseInt(kLoc.substring(3, 6), 10);
    const ndlRow = db.prepare(`
      SELECT NDL_url FROM krm_ndl WHERE Book = ? AND Kazama = ?
    `).get(entry.volume_name, page) as { NDL_url: string } | undefined;
    ndl_url = ndlRow?.NDL_url ?? null;
  }

  return { ...entry, notes, wakunList, ndl_url, crossRefs: getCrossRefs(entry.hanzi_entry, 'KRM', entryId) };
}

export function getTSJEntry(sjid: string): TsjEntryDetail | null {
  const db = getDb();

  const entry = db.prepare(`
    SELECT SJID, SJ2ID, SJ_Rinsen, SJ_vol_radical, SJ_radical, Entry, Entry_original
    FROM tsj_entries WHERE SJID = ?
  `).get(sjid) as {
    SJID: string; SJ2ID: string; SJ_Rinsen: string | null;
    SJ_vol_radical: string; SJ_radical: string;
    Entry: string | null; Entry_original: string | null;
  } | undefined;
  if (!entry) return null;

  const definitions = db.prepare(`
    SELECT TSJ2ID, Entry_word, SJ_def, SJ_remarks, ZhangLei_page
    FROM tsj_definitions WHERE TSJ2ID = ? ORDER BY rowid
  `).all(entry.SJ2ID) as TsjDefinition[];

  const wakunList = db.prepare(`
    SELECT tsj_id, sj_w_id, entry_text, entry_type, def_manyogana,
           reading_kana_kanji, reading_historical_kana, nikkoku_id
    FROM tsj_wakun WHERE tsj_id = ? ORDER BY sj_w_id
  `).all(sjid) as TsjWakun[];

  // SJIDの先頭6文字（例: s0104a）がNDLテーブルの葉IDに対応する
  const leaf = sjid.slice(0, 6);
  const ndlRow = db.prepare(`
    SELECT "NDL_URL_813.2-Sy968s_1916" as ndl_url, NIJL_Shoryobu_micro as nijl_url
    FROM tsj_ndl WHERE SJ_vol_leaf = ? LIMIT 1
  `).get(leaf) as { ndl_url: string | null; nijl_url: string | null } | undefined;

  return {
    source_id: 'TSJ',
    entry_id: entry.SJID,
    hanzi_entry: entry.Entry ?? '',
    volume_name: entry.SJ_vol_radical ?? '',
    radical_name: entry.SJ_radical ?? '',
    SJ2ID: entry.SJ2ID,
    SJ_Rinsen: entry.SJ_Rinsen ?? null,
    Entry_original: entry.Entry_original ?? null,
    definitions,
    wakunList,
    ndl_url: ndlRow?.ndl_url ?? null,
    nijl_url: ndlRow?.nijl_url ?? null,
    crossRefs: getCrossRefs(entry.Entry ?? '', 'TSJ', sjid),
  };
}

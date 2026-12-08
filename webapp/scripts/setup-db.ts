import Database from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const KRM_DB = path.join(__dirname, '..', '..', 'krm.db');
const APP_DB = path.join(__dirname, '..', 'data', 'krm_app.db');

// Create data directory
fs.mkdirSync(path.dirname(APP_DB), { recursive: true });

// Remove existing DB and WAL/SHM files to avoid stale lock state
for (const ext of ['', '-wal', '-shm']) {
  const f = APP_DB + ext;
  if (fs.existsSync(f)) fs.unlinkSync(f);
}

const src = new Database(KRM_DB, { readonly: true });
const dst = new Database(APP_DB);
dst.pragma('journal_mode = WAL');

console.log('Copying tables from krm.db...');

// Copy table schemas
const tables = src.prepare("SELECT name, sql FROM sqlite_master WHERE type='table'").all() as { name: string; sql: string }[];
for (const { name, sql } of tables) {
  dst.exec(sql);
  const rows = src.prepare(`SELECT * FROM "${name}"`).all();
  if (rows.length === 0) continue;
  const cols = Object.keys(rows[0] as object);
  const placeholders = cols.map(() => '?').join(',');
  const insert = dst.prepare(`INSERT INTO "${name}" (${cols.map((c) => `"${c}"`).join(',')}) VALUES (${placeholders})`);
  const insertMany = dst.transaction((rs: unknown[]) => {
    for (const row of rs) insert.run(Object.values(row as object));
  });
  insertMany(rows);
  console.log(`  ${name}: ${rows.length} rows`);
}

src.close();

// Create FTS5 virtual table
console.log('Creating FTS5 index...');
dst.exec(`
  CREATE VIRTUAL TABLE IF NOT EXISTS krm_fts USING fts5(
    entry_id UNINDEXED,
    hanzi_entry,
    definition,
    wakun_forms,
    wakun_hanzi,
    remarks,
    tokenize = 'unicode61'
  );
`);

// Populate FTS5 with krm_main + wakun data
const entries = dst.prepare(`SELECT entry_id, hanzi_entry, definition FROM krm_main`).all() as { entry_id: string; hanzi_entry: string; definition: string }[];

const wakunMap = new Map<string, string[]>();
const wakuns = dst.prepare(`
  SELECT n.entry_id, w.wakun_form FROM krm_wakun w
  JOIN krm_notes n ON w.definition_seq_id = n.definition_seq_id
`).all() as { entry_id: string; wakun_form: string }[];
for (const w of wakuns) {
  if (!wakunMap.has(w.entry_id)) wakunMap.set(w.entry_id, []);
  wakunMap.get(w.entry_id)!.push(w.wakun_form);
}

// 和訓の漢字表記（wakun_standard_hanzi / variant_hanzi_for_wakun）。
// 「ウヘニ（於）」「ツツシム（備）;ツツシム（俻）」の括弧内の字を取り出し、見出しの異体字
// （例: 扵）に関係なく標準表記（於）や異体字表記からも和訓にたどり着けるようにする。
// IDS・■〓を含む表記は unicode61 で構成字に化けるため除外（見出しは hanzi_entry の完全一致で引ける）。
const wakunHanziMap = new Map<string, Set<string>>();
const wakunHanziRows = dst.prepare(`
  SELECT n.entry_id, w.wakun_standard_hanzi, w.variant_hanzi_for_wakun FROM krm_wakun w
  JOIN krm_notes n ON w.definition_seq_id = n.definition_seq_id
`).all() as { entry_id: string; wakun_standard_hanzi: string | null; variant_hanzi_for_wakun: string | null }[];
for (const w of wakunHanziRows) {
  for (const field of [w.wakun_standard_hanzi, w.variant_hanzi_for_wakun]) {
    if (!field) continue;
    for (const item of field.split(';')) {
      const m = item.match(/[（(]([^）)]+)[）)]\s*$/);
      if (!m) continue;
      const h = m[1].trim();
      if (!h || /[\u2FF0-\u2FFF\u25A0\u3013]/.test(h)) continue;
      if (!wakunHanziMap.has(w.entry_id)) wakunHanziMap.set(w.entry_id, new Set());
      wakunHanziMap.get(w.entry_id)!.add(h);
    }
  }
}

const remarksMap = new Map<string, string[]>();
const remarksList = dst.prepare(`
  SELECT entry_id, remarks FROM krm_notes
  WHERE remarks IS NOT NULL AND remarks != ''
`).all() as { entry_id: string; remarks: string }[];
for (const r of remarksList) {
  if (!remarksMap.has(r.entry_id)) remarksMap.set(r.entry_id, []);
  remarksMap.get(r.entry_id)!.push(r.remarks);
}

const insertFts = dst.prepare(`INSERT INTO krm_fts(entry_id, hanzi_entry, definition, wakun_forms, wakun_hanzi, remarks) VALUES (?,?,?,?,?,?)`);
const insertFtsMany = dst.transaction(() => {
  for (const e of entries) {
    const wForms   = (wakunMap.get(e.entry_id) ?? []).join(' ');
    const wHanzi   = [...(wakunHanziMap.get(e.entry_id) ?? [])].join(' ');
    const remarksText = (remarksMap.get(e.entry_id) ?? []).join(' ');
    insertFts.run(e.entry_id, e.hanzi_entry, e.definition ?? '', wForms, wHanzi, remarksText);
  }
});
insertFtsMany();
console.log(`FTS5: ${entries.length} entries indexed`);

// Create indexes
dst.exec(`CREATE INDEX IF NOT EXISTS idx_main_entry_id ON krm_main(entry_id)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_notes_entry_id ON krm_notes(entry_id)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_notes_def_seq ON krm_notes(definition_seq_id)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_wakun_def_seq ON krm_wakun(definition_seq_id)`);

// Build itaiji_groups table from NIHU 異体漢字対応テーブル (CC-BY 4.0)
const ITAIJI_TSV = path.join(__dirname, '..', '..', '異体漢字対応テーブル111220版_TSV221111.txt');
if (fs.existsSync(ITAIJI_TSV)) {
  console.log('Building itaiji_groups table...');
  dst.exec(`DROP TABLE IF EXISTS itaiji_groups`);
  dst.exec(`DROP INDEX IF EXISTS idx_itaiji_char`);
  dst.exec(`
    CREATE TABLE IF NOT EXISTS itaiji_groups (
      group_id    TEXT NOT NULL,
      char        TEXT NOT NULL,
      unicode_hex TEXT NOT NULL
    )
  `);

  const lines = fs.readFileSync(ITAIJI_TSV, 'utf-8').split('\n');
  const insertItaiji = dst.prepare(
    `INSERT INTO itaiji_groups (group_id, char, unicode_hex) VALUES (?, ?, ?)`
  );
  const insertAll = dst.transaction(() => {
    let count = 0;
    for (const line of lines) {
      const cols = line.split('\t');
      if (cols.length < 2) continue;
      const groupId = cols[0].trim();
      // Skip header row
      if (groupId === '整理番号') continue;
      if (!groupId) continue;
      // Columns: [group_id, char1, unicode1, char2, unicode2, char3, unicode3, char4, unicode4]
      for (let i = 0; i < 4; i++) {
        const charVal = (cols[1 + i * 2] ?? '').trim();
        const hexVal  = (cols[2 + i * 2] ?? '').trim();
        if (charVal) {
          insertItaiji.run(groupId, charVal, hexVal);
          count++;
        }
      }
    }
    return count;
  });
  let inserted = insertAll();

  // 追加の異体字ペアJSON（[{"c1":"A","c2":"B"}, ...]）を既存グループに統合する。
  // 環境変数 KRM_ITAIJI_JSON にカンマ区切りでパス指定。未指定なら何もしない。
  const extraPaths = (process.env.KRM_ITAIJI_JSON ?? '').split(',').map(s => s.trim()).filter(Boolean);
  if (extraPaths.length > 0) {
    const parent = new Map<string, string>();
    const find = (x: string): string => {
      if (!parent.has(x)) parent.set(x, x);
      let r = x;
      while (parent.get(r) !== r) r = parent.get(r)!;
      parent.set(x, r);
      return r;
    };
    const union = (a: string, b: string) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };
    const existing = dst.prepare(`SELECT group_id, char, unicode_hex FROM itaiji_groups`)
      .all() as { group_id: string; char: string; unicode_hex: string }[];
    const charGroup = new Map<string, string>();
    const charHex = new Map<string, string>();
    for (const r of existing) {
      if (!charGroup.has(r.char)) charGroup.set(r.char, r.group_id);
      charHex.set(r.char, r.unicode_hex);
      union('G:' + r.group_id, 'C:' + r.char);
    }
    for (const p of extraPaths) {
      const pairs = JSON.parse(fs.readFileSync(p, 'utf-8')) as { c1: string; c2: string }[];
      for (const { c1, c2 } of pairs) union('C:' + c1, 'C:' + c2);
      console.log(`  merged itaiji pairs: ${p} (${pairs.length})`);
    }
    const members = new Map<string, Set<string>>();
    for (const k of [...parent.keys()]) {
      if (!k.startsWith('C:')) continue;
      const root = find(k);
      if (!members.has(root)) members.set(root, new Set());
      members.get(root)!.add(k.slice(2));
    }
    dst.exec(`DELETE FROM itaiji_groups`);
    const rebuild = dst.transaction(() => {
      let seq = 0, n = 0;
      for (const set of members.values()) {
        const gid = [...set].map(c => charGroup.get(c)).find(Boolean) ?? `X${String(++seq).padStart(4, '0')}`;
        for (const c of set) { insertItaiji.run(gid, c, charHex.get(c) ?? ''); n++; }
      }
      return n;
    });
    inserted = rebuild();
  }
  dst.exec(`CREATE INDEX IF NOT EXISTS idx_itaiji_char ON itaiji_groups(char)`);
  console.log(`  itaiji_groups: ${inserted} chars inserted`);
} else {
  console.warn(`  NIHU itaiji TSV not found, skipping: ${ITAIJI_TSV}`);
}

// ===== TSJ Tables =====
const HDIC_DIR = path.join(__dirname, '..', '..', '..', 'HDIC');

function parseTsvFile(filePath: string): { headers: string[]; rows: string[][] } {
  const lines = fs.readFileSync(filePath, 'utf-8').split('\n');
  const nonComment = lines.filter(l => !l.startsWith('#'));
  if (nonComment.length === 0) return { headers: [], rows: [] };
  const headers = nonComment[0].split('\t').map(h => h.trim());
  const rows = nonComment.slice(1).filter(l => l.trim()).map(l => l.split('\t'));
  return { headers, rows };
}

function loadTsvToTable(db: Database.Database, tableName: string, filePath: string): number {
  const { headers, rows } = parseTsvFile(filePath);
  db.exec(`DROP TABLE IF EXISTS "${tableName}"`);
  const colDefs = headers.map(h => `"${h}" TEXT`).join(', ');
  db.exec(`CREATE TABLE "${tableName}" (${colDefs})`);
  if (rows.length === 0) return 0;
  const colNames = headers.map(h => `"${h}"`).join(', ');
  const placeholders = headers.map(() => '?').join(', ');
  const insert = db.prepare(`INSERT INTO "${tableName}" (${colNames}) VALUES (${placeholders})`);
  const insertAll = db.transaction(() => {
    for (const row of rows) {
      const vals = headers.map((_, i) => (row[i] ?? '').trim() || null);
      insert.run(vals);
    }
  });
  insertAll();
  return rows.length;
}

console.log('\nLoading TSJ tables...');

const tsjFiles: { file: string; table: string }[] = [
  { file: 'TSJ_entries.tsv',     table: 'tsj_entries' },
  { file: 'TSJ_definitions.tsv', table: 'tsj_definitions' },
  { file: 'TSJ_wakun.tsv',       table: 'tsj_wakun' },
  { file: 'TSJ_ndl.tsv',         table: 'tsj_ndl' },
];

for (const { file, table } of tsjFiles) {
  const count = loadTsvToTable(dst, table, path.join(HDIC_DIR, file));
  console.log(`  TSJ: ${count} rows → ${table}`);
}

// 国文学研究資料館（国書データベース）の URL を、新サイトの形式に直す。
//  - 旧ドメイン kotenseki.nijl.ac.jp は、証明書が dbrec.nijl.ac.jp 用になっており、ブラウザが警告を出す（2026-12 確認）。
//  - 新サイト kokusho.nijl.ac.jp に /viewer/ のパスはなく、書誌詳細は /biblio/{書誌ID}/{コマ番号}
//    （旧サイトの転送先も同じ形）。例:
//      https://kotenseki.nijl.ac.jp/biblio/100290337/viewer/29 → https://kokusho.nijl.ac.jp/biblio/100290337/29
// HDIC 側の TSJ_ndl.tsv は、ドメインだけ kokusho に直してある（/viewer/ は残っている）。
// HDIC が新形式に直れば、この変換は対象がなくなるだけで害はない。
const nijlRows = dst.prepare(
  `SELECT rowid, NIJL_Shoryobu_micro AS url FROM tsj_ndl WHERE NIJL_Shoryobu_micro LIKE '%.nijl.ac.jp/biblio/%/viewer/%'`
).all() as { rowid: number; url: string }[];
const nijlUpdate = dst.prepare(`UPDATE tsj_ndl SET NIJL_Shoryobu_micro = ? WHERE rowid = ?`);
let nijlFixed = 0;
dst.transaction(() => {
  for (const r of nijlRows) {
    const fixed = r.url.replace(
      /^(https?:)\/\/(?:kotenseki|kokusho)\.nijl\.ac\.jp\/biblio\/(\d+)\/viewer\/(\d+)(.*)$/,
      '$1//kokusho.nijl.ac.jp/biblio/$2/$3$4'
    );
    if (fixed !== r.url) { nijlUpdate.run(fixed, r.rowid); nijlFixed++; }
  }
})();
console.log(`  TSJ: NIJL の URL を kokusho.nijl.ac.jp の新形式に変換: ${nijlFixed} / ${nijlRows.length} 件`);

dst.exec(`CREATE INDEX IF NOT EXISTS idx_tsj_entries_sjid  ON tsj_entries(SJID)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_tsj_entries_sj2id ON tsj_entries(SJ2ID)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_tsj_def_tsj2id    ON tsj_definitions(TSJ2ID)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_tsj_wakun_tsj_id  ON tsj_wakun(tsj_id)`);

// Build TSJ FTS5 (Entry + SJ_def + reading_historical_kana)
console.log('Building TSJ FTS5 index...');
dst.exec(`DROP TABLE IF EXISTS tsj_fts`);
dst.exec(`
  CREATE VIRTUAL TABLE tsj_fts USING fts5(
    sjid       UNINDEXED,
    entry,
    definition,
    wakun,
    tokenize = 'unicode61'
  )
`);

const tsjEntries = dst.prepare(
  `SELECT SJID, SJ2ID, Entry FROM tsj_entries`
).all() as { SJID: string; SJ2ID: string; Entry: string | null }[];

// SJ2ID → aggregated SJ_def  (tsj_definitions.TSJ2ID = tsj_entries.SJ2ID)
const tsjDefMap = new Map<string, string[]>();
(dst.prepare(
  `SELECT TSJ2ID, SJ_def FROM tsj_definitions WHERE SJ_def IS NOT NULL`
).all() as { TSJ2ID: string; SJ_def: string }[]).forEach(d => {
  if (!tsjDefMap.has(d.TSJ2ID)) tsjDefMap.set(d.TSJ2ID, []);
  tsjDefMap.get(d.TSJ2ID)!.push(d.SJ_def);
});

// SJID → aggregated reading_historical_kana  (tsj_wakun.tsj_id = tsj_entries.SJID)
const tsjWakunMap = new Map<string, string[]>();
(dst.prepare(
  `SELECT tsj_id, reading_historical_kana FROM tsj_wakun WHERE reading_historical_kana IS NOT NULL`
).all() as { tsj_id: string; reading_historical_kana: string }[]).forEach(w => {
  if (!tsjWakunMap.has(w.tsj_id)) tsjWakunMap.set(w.tsj_id, []);
  tsjWakunMap.get(w.tsj_id)!.push(w.reading_historical_kana);
});

const insertTsjFts = dst.prepare(
  `INSERT INTO tsj_fts(sjid, entry, definition, wakun) VALUES (?, ?, ?, ?)`
);
dst.transaction(() => {
  for (const e of tsjEntries) {
    const defs  = (tsjDefMap.get(e.SJ2ID)   ?? []).join(' ');
    const wakun = (tsjWakunMap.get(e.SJID)   ?? []).join(' ');
    insertTsjFts.run(e.SJID, e.Entry ?? '', defs, wakun);
  }
})();
console.log(`  tsj_fts: ${tsjEntries.length} entries indexed`);

// ===== KTB / SYP Tables =====
console.log('\nLoading KTB / SYP tables...');

const otherFiles: { file: string; table: string }[] = [
  { file: 'KTB.tsv', table: 'ktb_entries' },
  { file: 'SYP.tsv', table: 'syp_entries' },
];
for (const { file, table } of otherFiles) {
  const count = loadTsvToTable(dst, table, path.join(HDIC_DIR, file));
  console.log(`  ${file}: ${count} rows → ${table}`);
}

dst.exec(`CREATE INDEX IF NOT EXISTS idx_ktb_tbid  ON ktb_entries(TBID)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_ktb_entry ON ktb_entries(Entry)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_ktb_syid  ON ktb_entries(SYID)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_syp_syid  ON syp_entries(SYID)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_syp_entry ON syp_entries(Entry)`);
dst.exec(`CREATE INDEX IF NOT EXISTS idx_tsj_entries_entry ON tsj_entries(Entry)`);

// FTS5: Entry + 定義文（KTB: TB_def、SYP: SY_def）
// 定義文は漢文の連続で、unicode61 のままだと句読点までが1語になり部分一致できない。
// そのため1字ずつ空白で区切って登録し、検索側も同じ区切りのフレーズで引く（lib/db.ts の spaceChars）。
const spaceChars = (t: string) => Array.from(t).filter(c => !/\s/.test(c)).join(' ');

function buildSimpleFts(ftsTable: string, srcTable: string, idCol: string, defCol: string) {
  dst.exec(`DROP TABLE IF EXISTS ${ftsTable}`);
  dst.exec(`
    CREATE VIRTUAL TABLE ${ftsTable} USING fts5(
      id         UNINDEXED,
      entry,
      definition,
      tokenize = 'unicode61'
    )
  `);
  const rows = dst.prepare(
    `SELECT "${idCol}" AS id, Entry, "${defCol}" AS def FROM ${srcTable}`
  ).all() as { id: string; Entry: string | null; def: string | null }[];
  const ins = dst.prepare(`INSERT INTO ${ftsTable}(id, entry, definition) VALUES (?, ?, ?)`);
  dst.transaction(() => {
    for (const r of rows) ins.run(r.id, spaceChars(r.Entry ?? ''), spaceChars(r.def ?? ''));
  })();
  console.log(`  ${ftsTable}: ${rows.length} entries indexed`);
}
buildSimpleFts('ktb_fts', 'ktb_entries', 'TBID', 'TB_def');
buildSimpleFts('syp_fts', 'syp_entries', 'SYID', 'SY_def');

dst.close();
console.log('Done! krm_app.db created at:', APP_DB);

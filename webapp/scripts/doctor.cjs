// webapp を動かすための環境診断（npm run doctor）。診断だけを行い、何も変更しない。
// どの Node でも動くよう、外部パッケージには依存しない（better-sqlite3 の読み込み確認を除く）。
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const WEBAPP = path.join(__dirname, '..');
const KRM = path.join(WEBAPP, '..');
const HDIC = path.join(KRM, '..', 'HDIC');
const KRM_DB = path.join(KRM, 'krm.db');
const APP_DB = path.join(WEBAPP, 'data', 'krm_app.db');
const ITAIJI = path.join(KRM, '異体漢字対応テーブル111220版_TSV221111.txt');
const KRM_TSVS = ['krm_main', 'krm_notes', 'krm_wakun', 'krm_pronunciations', 'krm_ndl'].map(n => path.join(KRM, n + '.tsv'));
const HDIC_TSVS = ['TSJ_entries', 'TSJ_definitions', 'TSJ_wakun', 'TSJ_ndl', 'KTB', 'SYP'].map(n => path.join(HDIC, n + '.tsv'));

const results = []; // { level: 'ok'|'warn'|'fail', msg, fix }
const add = (level, msg, fix) => results.push({ level, msg, fix });
const mtime = f => fs.statSync(f).mtimeMs;
const exists = f => fs.existsSync(f);
const fmt = ms => new Date(ms).toISOString().slice(0, 10);

// 1. Node
const want = fs.readFileSync(path.join(WEBAPP, '.nvmrc'), 'utf-8').trim().replace(/^v/, '');
const have = process.versions.node;
if (have.split('.')[0] === want.split('.')[0]) add('ok', `Node.js v${have}`);
else add('fail', `Node.js が違う（必要 v${want}、現在 v${have}）`,
  'webapp/ で `nvm use`（エージェントの非対話シェルでは先に `source ~/.nvm/nvm.sh`）。未インストールなら `nvm install`');

// 2. node_modules と better-sqlite3
if (!exists(path.join(WEBAPP, 'node_modules'))) {
  add('fail', 'node_modules がない', 'webapp/ で `npm install`（Node 24 に切り替えた後で）');
} else {
  try {
    const Database = require('better-sqlite3');
    new Database(':memory:').close();
    add('ok', 'better-sqlite3 を読み込める');
  } catch (e) {
    const m = String(e && e.message);
    if (/NODE_MODULE_VERSION/.test(m)) {
      add('fail', 'better-sqlite3 が別の Node 向けにビルドされている',
        have.split('.')[0] === want.split('.')[0]
          ? 'webapp/ で `npm rebuild better-sqlite3`'
          : 'Node を合わせる（上の項目）。それでも読み込めなければ `npm rebuild better-sqlite3`');
    } else {
      add('fail', `better-sqlite3 を読み込めない: ${m.split('\n')[0]}`, 'webapp/ で `npm install`、だめなら `npm rebuild better-sqlite3`');
    }
  }
}

// 3. krm.db（TSV から作る）
const krmTsvMissing = KRM_TSVS.filter(f => !exists(f));
const tsvNewest = Math.max(...KRM_TSVS.filter(exists).map(mtime), 0);
const sqliteUtils = spawnSync('sqlite-utils', ['--version'], { encoding: 'utf-8' });
const hasSqliteUtils = sqliteUtils.status === 0;
const dbFix = 'README 手順2（Python 3 + `pip install sqlite-utils` のあと、TSV から作り直す。旧 krm.db は削除ではなく退避）'
  + (hasSqliteUtils ? '' : '。sqlite-utils が見つからない（venv を使っている場合は有効化する）');
if (krmTsvMissing.length) {
  add('fail', `krm の TSV がない: ${krmTsvMissing.map(f => path.basename(f)).join(', ')}`, 'krm リポジトリのルートで実行しているか確認');
} else if (!exists(KRM_DB)) {
  add('fail', 'krm.db がない', dbFix);
} else if (mtime(KRM_DB) < tsvNewest) {
  add('warn', `krm.db（${fmt(mtime(KRM_DB))}）が TSV（${fmt(tsvNewest)}）より古い。TSV の修正が反映されない`, dbFix);
} else {
  add('ok', `krm.db がある（${fmt(mtime(KRM_DB))}、TSV より新しい）`);
}

// 4. HDIC（TSJ・KTB・SYP）
const hdicMissing = HDIC_TSVS.filter(f => !exists(f));
if (hdicMissing.length) {
  add('fail', `HDIC の TSV がない: ${hdicMissing.map(f => path.basename(f)).join(', ')}`,
    '`krm` と同じ階層に HDIC をクローン: `git clone https://github.com/shikeda/HDIC.git`（フォルダ名は大文字小文字も `HDIC`）');
} else add('ok', 'HDIC の TSV（TSJ・KTB・SYP）がある');

// 5. 異体字テーブル（任意）
if (exists(ITAIJI)) add('ok', '異体字テーブルがある');
else add('warn', '異体字テーブルがない（異体字検索が無効になる。なくても起動はできる）',
  'README 手順4。入手先: https://www.bridge.nihu.jp/researchdata/file/20221125_ITOBYb');

// 6. アプリ用 DB
if (!exists(APP_DB)) {
  add('fail', 'webapp/data/krm_app.db がない', 'Node を合わせたうえで `npm run setup-db`');
} else {
  const sources = [KRM_DB, ...HDIC_TSVS, ITAIJI, path.join(__dirname, 'setup-db.ts')].filter(exists);
  const newest = Math.max(...sources.map(mtime));
  if (mtime(APP_DB) < newest) {
    const which = sources.filter(f => mtime(f) > mtime(APP_DB)).map(f => path.basename(f));
    add('warn', `krm_app.db（${fmt(mtime(APP_DB))}）が元データより古い: ${which.join(', ')}`, '`npm run setup-db` で再生成');
  } else add('ok', `krm_app.db がある（${fmt(mtime(APP_DB))}）`);
}

// 出力
const mark = { ok: '✔', warn: '⚠', fail: '✖' };
console.log('\nwebapp 環境診断\n');
for (const r of results) console.log(`  ${mark[r.level]} ${r.msg}`);
const todo = results.filter(r => r.fix);
if (todo.length) {
  console.log('\n対処（上から順に）:');
  todo.forEach((r, i) => console.log(`  ${i + 1}. ${r.fix}`));
}
const fails = results.filter(r => r.level === 'fail').length;
const warns = results.filter(r => r.level === 'warn').length;
console.log(fails ? '\n→ そのままでは起動できません。' : warns ? '\n→ 起動はできますが、上の警告を確認してください。' : '\n→ 問題ありません。`npm run dev` で起動できます。');
process.exit(fails ? 1 : 0);

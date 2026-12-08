// npm run dev / setup-db の前に Node のバージョンを確認する（predev・presetup-db から呼ぶ）。
// better-sqlite3 は、インストール時の Node に依存するネイティブモジュールのため、
// 合わないと分かりにくい NODE_MODULE_VERSION エラーになる。
const fs = require('fs');
const path = require('path');

const want = fs.readFileSync(path.join(__dirname, '..', '.nvmrc'), 'utf-8').trim().replace(/^v/, '');
const have = process.versions.node;

if (have.split('.')[0] !== want.split('.')[0]) {
  console.error(`
Node.js のバージョンが合っていません。
  必要: v${want}（webapp/.nvmrc）
  現在: v${have}

webapp/ で次を実行してから、やり直してください:
  nvm use
（ターミナルを開くたびに必要です。未インストールなら nvm install）
`);
  process.exit(1);
}

// Node が合っていても、node_modules が別の Node でビルドされていると読み込めない
try {
  const Database = require('better-sqlite3');
  new Database(':memory:').close();
} catch (e) {
  if (/NODE_MODULE_VERSION/.test(String(e && e.message))) {
    console.error(`
better-sqlite3 が、別のバージョンの Node 向けにビルドされています（現在 Node v${have}）。
webapp/ で次を実行してから、やり直してください:
  npm rebuild better-sqlite3
（環境全体の診断は: npm run doctor）
`);
    process.exit(1);
  }
}

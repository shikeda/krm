# KRM 検索Webアプリ

観智院本類聚名義抄データベース（KRM）の検索・閲覧Webアプリです。
見出し字・定義文・和訓をFTS5全文検索できます。

**技術構成：** Next.js 16 + TypeScript + Tailwind CSS + better-sqlite3 + SQLite FTS5

---

## 環境構築（初回セットアップ）

### AIエージェントに任せる場合（Claude Code・Codex など）

環境は人によって違うので、エージェントに確認と整備を任せるのが簡単です。`krm/` で次のように指示してください。

> `webapp/AGENTS.md` の「環境確認と起動」に従って、webapp を実行できる環境を確認し、不足があれば整備してください。そのうえで webapp を起動してください。

エージェントは `npm run doctor`（環境診断）を実行し、結果に従って整備します。診断は人も使えます（下記）。以下は、手動でセットアップする場合の説明です。

### 環境診断: `npm run doctor`

`webapp/` で実行すると、次を確認して、足りないものと対処を表示します（何も変更しません）。

- Node.js のバージョン（`.nvmrc`）、`better-sqlite3` を読み込めるか
- `krm.db` の有無と、**TSV より古くないか**（古いと TSV の修正が反映されない）
- `HDIC` の TSV（TSJ・KTB・SYP）、異体字テーブルの有無
- `data/krm_app.db` の有無と、元データより古くないか

```bash
nvm use
npm run doctor
```

よくあるつまずき:

| 症状 | 原因と対処 |
|---|---|
| `nvm run setup-db` で失敗する | `nvm run` は npm のスクリプトではなく、`node setup-db` を実行する。**`npm run setup-db`** を使う |
| 「Node.js のバージョンが合っていません」 | `webapp/` で `nvm use`（ターミナルごとに必要） |
| 「better-sqlite3 が、別のバージョンの Node 向けにビルドされています」 | Node 20 などで `npm install` した後に Node 24 に切り替えた状態。Node 24 で `npm rebuild better-sqlite3` |
| TSV を直したのに、アプリに反映されない | `krm.db` が古い。手順2で作り直し、`npm run setup-db` |

### 前提条件

- Node.js 24.15.0（`webapp/.nvmrc` で指定）
  - nvm を使う場合は、**ターミナルを開くたびに** `webapp/` で `nvm use` が必要です（`npm run setup-db`・`npm run dev` の前に毎回）。新しいターミナルでは Node が既定のバージョンに戻ります。
  - Node のメジャーバージョンが `.nvmrc` と違うと、`npm run dev`・`npm run setup-db` は実行前に止まり、「Node.js のバージョンが合っていません」と表示されます（`scripts/check-node.cjs`）。
  - 毎回の `nvm use` を省きたい場合は、nvm の公式の方法（`cd` のときに `.nvmrc` を自動で読む関数を `~/.bashrc` に入れる）があります。→ [nvm の README「Deeper Shell Integration」](https://github.com/nvm-sh/nvm#deeper-shell-integration)
- Python 3.x + pip（krm.db生成に使用）

### 手順

**1. リポジトリをclone**

```bash
git clone -b webapp https://github.com/shikeda/krm.git
cd krm
```

**新撰字鏡（TSJ）・篆隷万象名義（KTB）・宋本玉篇（SYP）も検索する場合は、`HDIC` リポジトリを `krm` と同じ階層にcloneしてください。**
`npm run setup-db`（手順5）が、TSJ・KTB・SYPのTSVを `krm` の隣の `HDIC` フォルダから直接読み込みます。

```bash
cd ..   # krm の親フォルダへ
git clone https://github.com/shikeda/HDIC.git
```

```
任意の親フォルダ/        ← 名前は自由（例: Hdic_data）
├── krm/                ← このリポジトリ（フォルダ名は自由）
│   ├── krm.db
│   └── webapp/
│       └── scripts/setup-db.ts
└── HDIC/               ← フォルダ名は `HDIC`（大文字小文字も一致させる）
    ├── TSJ_entries.tsv
    ├── TSJ_definitions.tsv
    ├── TSJ_wakun.tsv
    ├── TSJ_ndl.tsv
    ├── KTB.tsv
    └── SYP.tsv
```

- `HDIC` は `krm` の親フォルダ直下に置く（サブフォルダ不可）。上の6つのTSVが `HDIC` 直下に必要。
- TSJ・KTB・SYPは `krm.db` を経由しない。`HDIC` 側のTSVを更新したら、`npm run setup-db` を再実行するだけで反映される。
- `HDIC` が見つからないと、`setup-db` はTSJの読み込みでエラーになる（TSJ・KTB・SYPの読み込み）。

**2. krm.dbを生成**

TSVファイルからSQLiteデータベースを作成します。

```bash
pip install sqlite-utils

for f in krm_main krm_notes krm_wakun krm_pronunciations krm_ndl; do
  echo "Loading $f..."
  grep -v '^#' ${f}.tsv | sqlite-utils insert krm.db $f - --tsv --detect-types
done
```

Windowsの場合（PowerShell）：

```powershell
pip install sqlite-utils

foreach ($f in @("krm_main","krm_notes","krm_wakun","krm_pronunciations","krm_ndl")) {
  Write-Host "Loading $f..."
  Get-Content "${f}.tsv" | Where-Object { $_ -notmatch '^#' } |
    sqlite-utils insert krm.db $f - --tsv --detect-types
}
```

> **TSVを更新したとき**: `krm.db` はTSVから自動では再生成されません。TSV（`krm_notes.tsv` など）を修正したら、
> 既存の `krm.db` を削除（または退避）してこの手順2をやり直し、その後に手順5の `npm run setup-db` を実行してください。
> `setup-db` は `krm.db` をコピーするだけなので、`krm.db` が古いままだとTSVの修正がアプリに反映されません。

**3. webappの依存パッケージをインストール**

```bash
cd webapp
npm install
```

**4. 異体字テーブルを配置（任意・推奨）**

異体字曖昧検索を使うには、NIHU の異体漢字対応テーブルを `krm/` リポジトリルートに配置してください。

- 入手先: <https://www.bridge.nihu.jp/researchdata/file/20221125_ITOBYb>
- ファイル名: `異体漢字対応テーブル111220版_TSV221111.txt`
- 配置先: `krm/` ディレクトリ直下（`krm.db` と同じ階層）
- ライセンス: CC-BY 4.0（人間文化研究機構）— `.gitignore` 済みのため手動配置が必要

ファイルがない場合は `setup-db` 実行時に警告を出してスキップします（異体字検索は無効になります）。

#### 追加の異体字ペア（任意）

NIHU テーブル以外の異体字ペアを、環境変数 `KRM_ITAIJI_JSON`（カンマ区切りで複数可）で追加できます。
形式は `[{"c1":"字A","c2":"字B"}, ...]` のペアリストで、`setup-db` 実行時に NIHU のグループへ統合されます
（同じ字を含むグループは1つに合流し、新規グループの `group_id` は `X0001` 形式）。

```bash
KRM_ITAIJI_JSON=/path/to/sbgy-dhsjr/itaiji_krm_search.json npm run setup-db
```

- `itaiji_krm_search.json`（`sbgy-dhsjr` リポジトリ）は、KRM 見出しの IDS 表記と集韻の字を結ぶ検索用ペア（例: `⿰■或` ↔ `𢨋`）。
- `krm_main.tsv` の欠字は `■`（U+25A0）、`krm_headword_chars.tsv` では `〓`（U+3013）で表記されるため、両方を登録している。
- `better-sqlite3` はビルド時の Node に依存する。`NODE_MODULE_VERSION` エラーが出たら、`node_modules` をビルドしたバージョンの Node で実行する（`.nvmrc` どおり `nvm use` した Node 24.15.0 で `npm install` していれば一致する）。
- `setup-db` は冒頭で既存の `data/krm_app.db` を削除する。失敗に備え、必要なら事前にバックアップを取ること。

**5. アプリ用DBを生成（FTS5インデックス付き）**

```bash
npm run setup-db
```

正常終了すると以下が表示されます（異体字テーブルあり）：

```
Copying tables from krm.db...
  krm_main: 32607 rows
  krm_notes: 119403 rows
  ...
FTS5: 32607 entries indexed
Building itaiji_groups table...
  itaiji_groups: 4902 chars inserted

Loading TSJ tables...
  ...
  tsj_fts: 24381 entries indexed
Done! krm_app.db created at: .../webapp/data/krm_app.db
```

**6. 開発サーバーを起動**

```bash
npm run dev
```

ブラウザで [http://localhost:3000](http://localhost:3000) を開きます。

---

## 起動・停止

```bash
# 起動
npm run dev

# 停止
Ctrl+C
```

---

## 機能

| 機能 | 説明 |
|---|---|
| 全文検索 | 見出し字・定義文・和訓をFTS5で横断検索 |
| 異体字曖昧検索 | 入力文字を異体字グループに展開してOR検索（後述） |
| 詳細表示 | krm_main・krm_notes・krm_wakunを統合表示 |
| NDLリンク | 国立国会図書館デジタルコレクションへのリンク |
| JKリンク | JapanKnowledge版日本国語大辞典へのリンク（北大プロキシ経由） |

### 検索対象（辞書ごと）

画面上部のタブで、類聚名義抄（KRM）・新撰字鏡（TSJ）・篆隷万象名義（KTB）・宋本玉篇（SYP）を切り替える。このアプリは KRM の解読を主目的とし、TSJ・KTB・SYP は参考の位置づけ。

| 辞書 | 検索対象 | 備考 |
|---|---|---|
| KRM | 下記 | |
| TSJ | 見出し字・定義文・和訓（歴史的仮名） | |
| KTB | 見出し字・定義文（`TB_def`） | 結果一覧に `Entry_type`（隸書・篆書併存・埋字・脱字・玉篇由来など）のバッジを表示 |
| SYP | 見出し字・定義文（`SY_def`） | |

- KTB・SYP の索引は、1字ずつ空白で区切って登録している（`setup-db.ts`）。そのため定義文の**部分一致**で引ける（例:「於逸」で「於逸反」にヒット）。KRM・TSJ は従来の単語単位のため、この点が異なる。
- KTB と SYP は `SYID` で結ばれ、詳細ページで相互に移動できる。
- KRM の結果一覧には、同じ見出し字を持つ他辞書を「他にも収録: TSJ KTB SYP」と表示する（完全一致のみ）。詳細ページの「他の字書の同字項目」には、異体字グループ経由の一致も出す（「（異体字）」と表示）。
- 画像・外部リンク（NDL・慶應など）は、KTB・SYP では扱わない。

#### KRM の検索対象

- 見出し字（hanzi_entry）
- 定義文（definition_elements）
- 和訓（wakun_elements）
- 和訓の漢字表記（wakun_standard_hanzi・variant_hanzi_for_wakun の括弧内の字。例:「ウヘニ（於）」→「於」）。見出しが異体字（扵など）でも、標準表記（於）から和訓にたどり着ける。IDS・■〓を含む表記は対象外

- 編者注（`krm_notes.remarks`）: KRM で「編者注（remarks）も検索する」にチェックしたときだけ対象（API は `remarks=1`）。既定はオフ。「広韻」「万象名義」のような引用元の名前が大量にヒットするのを避けるため。オンのとき、編者注だけにヒットした見出しには一覧に「編者注にヒット」と表示される。TSJ・KTB・SYP には適用されない

---

## 異体字曖昧検索

### 概要

検索フォームの「異体字を含めて検索」チェックボックスを有効にすると、
入力文字の異体字グループを展開してOR検索します（案A：クエリ展開方式）。

**例：** 「亜」で検索 → FTS5クエリ `"亜" OR "亞" OR "亚"` を実行  
**例：** 「体」で検索 → FTS5クエリ `"体" OR "體"` を実行

チェック状態はURLパラメータ（`?q=亜&itaiji=1`）に反映され、
ページリロード後も維持されます。

### 実装ファイル

| ファイル | 役割 |
|---|---|
| `lib/itaiji.ts` | `getItaijiGroup` / `expandQueryWithItaiji` — 異体字展開ロジック |
| `app/api/search/route.ts` | `itaiji=1` パラメータ受信、FTS5クエリ構築 |
| `scripts/setup-db.ts` | NIHUデータを `itaiji_groups` テーブルとしてDBに投入 |

### 複数文字クエリの展開方針

複数文字のクエリ（例：「人体」）は、**文字ごとに展開してOR結合**する。
フレーズ置換パターンの全列挙（例：「人体」「人體」の2パターン）は
文字数に対して指数的に増加するため採用しない。
この方針は `lib/itaiji.ts` の `expandQueryWithItaiji` 関数コメントに記載している。

### IDS 見出しの検索

見出しに `⿰■或` のような IDS（U+2FF0–2FFF）や `■`・`〓` を含む語は、FTS5 の `unicode61` では記号が区切り文字として捨てられ、
構成字（例: `或`）だけのフレーズ検索になってノイズが増える。そのため KRM の異体字検索（`itaiji=1`）では次のように扱う。

- 展開結果のうち IDS 語は FTS5 に渡さず、`krm_main.hanzi_entry` との完全一致で引く（`lib/db.ts` の `isIdsTerm` / `exactTerms`）。
- クエリ全体が IDS 語のとき（例: `⿰■或` を直接入力）は、1字ずつに分解せず全体で `itaiji_groups` を引く。
  グループ未登録の IDS 語は、その語自体の完全一致のみ。
- TSJ・KTB・SYP は従来どおり（IDS 語も FTS5 経由）。
- IDS 語を含む検索結果は `entry_id` 順（それ以外は FTS5 の `rank` 順）。

### ソースコードのライセンス

`webapp/` 以下のWebアプリケーションのソースコードはMIT Licenseのもとに提供される。
KRMのデータおよびドキュメントはリポジトリルートのCC BY-SA 4.0に従う。
外部データであるNIHU異体漢字対応テーブルは、下記のCC-BY 4.0に従う。

### 異体字データとライセンス

| 項目 | 内容 |
|---|---|
| データ名 | 異体漢字対応テーブル |
| 提供者 | 人間文化研究機構（NIHU） |
| ライセンス | **CC-BY 4.0**（クレジット表記必須） |
| URL | https://www.bridge.nihu.jp/researchdata/file/20221125_ITOBYb |
| 元ファイル | `../異体漢字対応テーブル111220版_TSV221111.txt` |
| DB格納テーブル | `itaiji_groups`（`group_id`, `char`, `unicode_hex`） |
| 収録規模 | 2,368グループ、4,902字 |

フッターに以下のクレジットを表示している：  
「異体字データ：人間文化研究機構 異体漢字対応テーブル（CC-BY 4.0）」

### カバレッジの限界

NIHUデータがカバーできるKRM見出し字は**約10%**にとどまる（18,203ユニーク字種中 約1,866字）。

主な理由：
- NIHUデータの対象は現代規格字（常用漢字・JIS X 0213・中国簡化字）が中心
- KRM見出しの約30%が補助漢字面（U+10000以上）の非BMP文字で、NIHUに未収録
- IDS（表意文字記述列）・`■`（未符号字）表記の文字はコード比較による照合が根本的に不可能

対象外の文字（漢籍・仏典由来の俗字・略字等）については、
将来的にGlyphWiki・CHISE IDS DB等との連携が必要になる。
詳しい分析は `~/claude/itaiji/README.md` を参照。

---

## ファイル構成

```
webapp/
├── app/
│   ├── api/
│   │   ├── search/route.ts      ← 全文検索API（itaiji=1 対応）
│   │   └── entry/[id]/route.ts  ← エントリ詳細API
│   ├── entry/[id]/page.tsx      ← 詳細ページ
│   └── page.tsx                 ← 検索トップページ（異体字チェックボックス）
├── lib/
│   ├── db.ts                    ← DB接続
│   ├── itaiji.ts                ← 異体字展開ロジック
│   └── types.ts                 ← 型定義
├── scripts/
│   └── setup-db.ts              ← DB生成スクリプト（itaiji_groups テーブル含む）
└── data/                        ← krm_app.db（.gitignore対象）
```

---

## データについて

- データの詳細は上位フォルダの [README_jp.md](../README_jp.md) を参照
- `krm.db`（元データ）は読み取り専用で参照し、一切変更しません
- `data/krm_app.db`はFTS5インデックス付きのアプリ専用DBで、`setup-db`で再生成できます

---

## トラブルシューティング

**`unable to open database file`エラー**

`krm.db`が`webapp/`の2つ上のフォルダに存在するか確認してください。

```bash
ls ../krm.db   # webappフォルダ内から実行
```

**`setup-db` が `TSJ_*.tsv` を開けずに失敗する（`ENOENT` など）**

`HDIC` リポジトリが `krm` と同じ階層にあるか確認してください（配置は[手順1](#手順)を参照）。

```bash
ls ../../HDIC/TSJ_entries.tsv   # webappフォルダ内から実行
```

**`Unexpected token '<'`エラー（ブラウザ）**

開発サーバーが起動していないか、ポートが競合しています。

```bash
# 起動確認
curl "http://localhost:3000/api/search?q=人"
```

**ポート競合**

```bash
# 別ポートで起動
npm run dev -- --port 3001
```

**`node_modules`関連エラー**

```bash
rm -rf node_modules .next
npm install
npm run dev
```

---

## 開発メモ

- `next.config.ts`の`turbopack`は削除済み（better-sqlite3との相性問題のため）
- `serverExternalPackages: ['better-sqlite3']`でwebpackがネイティブモジュールを正しく処理
- 辞書は `lib/sources.ts` の `SOURCES`（KRM・TSJ・KTB・SYP）で定義。`source_id` で辞書を識別する

---

## 参考リンク

- [KRMデータベース](https://github.com/shikeda/krm)
- [HDICプロジェクト](https://viewer.hdic.jp/)
- [Next.js Documentation](https://nextjs.org/docs)

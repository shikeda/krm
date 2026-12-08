## 環境確認と起動（「webapp を実行できる環境を確認し、整備して起動して」と頼まれたとき）

1. `webapp/` で、まず診断する。**診断だけで、何も変更しない。**
   ```bash
   source ~/.nvm/nvm.sh && nvm use     # 非対話シェルでは nvm の読み込みが先に必要。.nvmrc の Node（24.15.0）になる
   npm run doctor                      # 環境診断。✖（起動不可）と ⚠（要確認）を、対処つきで表示する
   ```
   `doctor` は Node が違っても動く。Node が違うときは、先に `nvm use`（未インストールなら `nvm install`）。
2. `doctor` の「対処」を、上から順に実行する。典型例:
   - `node_modules` がない → `npm install`（Node 24 に切り替えた後で）
   - better-sqlite3 が別の Node 向け → `npm rebuild better-sqlite3`
   - `krm.db` がない、または TSV より古い → `README.md` 手順2。Python 3 と `sqlite-utils` が要る。**旧 `krm.db` は削除せず、名前を変えて退避する**（`krm.db.bak_日付`、gitignore 済み）
   - `HDIC` の TSV がない → `krm` と同じ階層に `git clone https://github.com/shikeda/HDIC.git`
   - `krm_app.db` がない、または元データより古い → `npm run setup-db`
3. もう一度 `npm run doctor` を実行して、✖ がなくなったことを確認する。⚠ は、内容をユーザーに伝える。
4. `npm run dev` で起動する（http://localhost:3000）。起動後、`curl` で `/api/search?q=天` が返ることを確認する。

守ること:
- `krm.db` を直接編集しない（再生成は、TSV から作り直す）。
- turbopack は使わない（`next dev --webpack` が正。`npm run dev` の既定のままでよい）。
- `webapp/data/` をコミットしない。
- ファイルの削除、システム全体へのインストール（Homebrew、apt など）、`HDIC` の変更は、ユーザーに確認してから行う。
- `npm run dev` を止めるときは、ポートを使っているプロセスを指定して止める（`pkill -f` はシェル自身を巻き込むことがある）。

## 辞書（source）追加時の注意

辞書の一覧・ラベル・バッジ色は `lib/sources.ts`（`SOURCES`）が正。現在は KRM・TSJ・KTB・SYP の4辞書。検索 API（`app/api/search/route.ts`）は、KRM 以外を `searchOther`（TSJ は `searchTSJ`、KTB・SYP は `searchKtbSyp`）に振り分ける。

`app/page.tsx` には、辞書ごとの機能制御に関して **必ずセットで変更すべき2箇所** がある：

1. **`runSearch()` 内の `params.set('itaiji', '1')`**  
   APIリクエストに `itaiji=1` を付与する条件
2. **`pushUrl()` 内の同条件**  
   URLパラメータに `itaiji=1` を書き込む条件

現在（KRM・TSJ・KTB・SYP）はどちらも `if (useItaiji)` で全辞書共通に適用している。  
新しい辞書 source（例: KTB）を追加する際、itaiji を特定辞書にのみ制限したい場合は、  
この2箇所を **同時に** 修正すること。

**やってはいけない** — 片方だけ変更すると次のような不整合が生じる：
- `runSearch` だけ修正 → チェックボックスは表示されるが `itaiji=1` がAPIに届かない（UIにフィードバックなし）
- `pushUrl` だけ修正 → URLには `itaiji=1` が入るが実際の検索リクエストには含まれない

また、チェックボックスの **表示条件** を変更する場合（例: `{source === 'KRM' && <label>…`）も  
上記2箇所と整合を確認すること。

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

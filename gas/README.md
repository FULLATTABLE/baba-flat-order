# GAS（Google Apps Script）のコード

このリポジトリの画面が使っているGASウェブアプリのコードです。
**ここに入っているコードだけが本番**、というルールで管理します。
GASエディタで直接書き換えず、下の「リリースの流れ」に沿って直してください。

## フォルダとGASプロジェクトの対応

| フォルダ | 使っている画面 | GASプロジェクト名 | スクリプトID | オーナー |
|---|---|---|---|---|
| `delivery-slip/` | `delivery-slip/camera.html`（納品書） | 馬場納品書読み取り | `1rLz5_7Xd4iD60sfPIPRU87jMYOJIWJS0rEUpbyEUssfO4eB_2ks750TV` | 矢吹さんのアカウント |
| `kitchen-layout/` | `flat-kitchen-layout/index.html` | 無題のプロジェクト（厨房レイアウト同期） | `1e4aSJambxzLRHcxzEn5j64JFMA7WxPLMImjxRuuQQ_19AZRJ0YlLdFzY` | isamu.nakajima@gmail.com |
| `wholesale-order/` | `index.html`（卸発注）、`photo-upload.html`（写真登録） | FLAT発注システム | `1IiGfGppjrIZfB-HjiLStAaLeKBumYXad1lxA1pmB_yJcImrT8nkxKgcz` | isamu.nakajima@gmail.com |
| `mentai-reservation/` | `mentai-reservation/*.html` | 明太F予約システム | `1FHP8csH7ZNz_XOPnxN3T1PaGssjN9q1xfquKUvtBvA11A3mRWPcb_iSU` | fullattable@gmail.com |
| `staff-skill/` | `shift-app/skill-form/index.html` | 無題のプロジェクト（スタッフ技能登録） | `17IduvvvfgS2wtNBI1IMvntJsVgpApD53HcjK2KUUWx0vPUB8KwOsCkLZ` | isamu.nakajima@gmail.com |

## リリースの流れ

**ルール**
- 本番のコードは、このリポジトリの `main` ブランチにあるものだけ
- GASエディタで直接書き換えない（`clasp push` も `main` からだけ）
- 変更は必ず「ブランチ → PR → レビュー（矢吹さん）→ マージ」を通す
- デプロイ（ウェブアプリの更新）は、本番の動きを変えるときだけ
- PCの `Documents\flat-gas` フォルダはもう使わない（最初の取り込み専用だった）

### 準備（初回だけ）

```powershell
npm install -g @google/clasp
clasp login          # isamu.nakajima@gmail.com でログイン
cd $HOME\Documents
git clone https://github.com/FULLATTABLE/baba-flat-order.git
```

### 毎回の手順

```powershell
# 1. main を最新にして、作業用ブランチを切る
cd $HOME\Documents\baba-flat-order
git checkout main
git pull
git checkout -b fix-mentai-xxx

# 2. GASの今のコードを取ってきて、mainとズレていないか確かめる
cd gas\mentai-reservation
clasp pull
git status           # 何も変わっていなければOK。変わっていたら、GASエディタで直接直された分なので先に相談する

# 3. コードを直してコミットし、PRを出す
git add .
git commit -m "明太: ○○を修正"
git push -u origin fix-mentai-xxx
#   → GitHubでPRを作る → レビューしてもらう → マージ

# 4. マージされたら、main からGASに上げる
cd $HOME\Documents\baba-flat-order
git checkout main
git pull
cd gas\mentai-reservation
clasp push
```

### デプロイ（本番の動きを変えるときだけ）

`clasp push` はGASのコード（HEAD）を更新するだけで、公開中のウェブアプリはまだ前のバージョンのままです。本番に反映するときは、

1. GASエディタの「デプロイ」→「デプロイを管理」
2. 今使っているデプロイの鉛筆マーク → バージョン「新バージョン」→「デプロイ」

**「新しいデプロイ」は作らない**こと（ウェブアプリのURLが変わって、画面側が動かなくなります）。
実行ユーザーは、そのGASのオーナーのアカウントで行うこと（例：明太フランス予約は fullattable@gmail.com）。

### 注意
- `.clasp.json`（スクリプトIDが書いてあるファイル）はコミットしてよい
- `.clasprc.json`（clasp のログイン情報）は **絶対にコミットしない**（`.gitignore` 済み。通常はユーザーのホームフォルダにできる）
- 秘密情報（キー・トークン・合言葉・PIN）はコードに書かず、下の置き場所に入れる

## 秘密情報の置き場所

キー・トークン・合言葉・PINは、コードに書かずにスクリプトプロパティ（またはスプレッドシートの設定シート）に置きます。

| フォルダ | 秘密情報の種類 | 置き場所 |
|---|---|---|
| `delivery-slip/` | Gemini APIキー | スクリプトプロパティ `GEMINI_API_KEY` |
| `kitchen-layout/` | 同期用の合言葉 | スクリプトプロパティ `ACCESS_TOKEN`（今回コードから移した） |
| `wholesale-order/` | LINEのチャネルアクセストークン | スプレッドシートの設定シート（`LINE_TOKEN`） |
| `mentai-reservation/` | LINEのチャネルアクセストークン・チャネルシークレット・スタッフPIN | スクリプトプロパティ `CHANNEL_ACCESS_TOKEN` / `CHANNEL_SECRET` / `STAFF_PIN` |
| `staff-skill/` | （今は秘密情報を使っていない。LINE通知を足すときは設定シートの `LINE_CHANNEL_ACCESS_TOKEN` を使う予定） | — |

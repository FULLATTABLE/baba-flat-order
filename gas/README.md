# GAS（Google Apps Script）のコード

このリポジトリの画面が使っているGASウェブアプリのコードです。
**ここに入っているコードだけが本番**、というルールで管理します。
GASエディタで直接書き換えず、このフォルダで直して `clasp push` してください。

## フォルダとGASプロジェクトの対応

| フォルダ | 使っている画面 | GASプロジェクト名 | スクリプトID | オーナー |
|---|---|---|---|---|
| `delivery-slip/` | `delivery-slip/camera.html`（納品書） | 馬場納品書読み取り | `1rLz5_7Xd4iD60sfPIPRU87jMYOJIWJS0rEUpbyEUssfO4eB_2ks750TV` | 矢吹さんのアカウント |
| `kitchen-layout/` | `flat-kitchen-layout/index.html` | 無題のプロジェクト（厨房レイアウト同期） | `1e4aSJambxzLRHcxzEn5j64JFMA7WxPLMImjxRuuQQ_19AZRJ0YlLdFzY` | isamu.nakajima@gmail.com |
| `wholesale-order/` | `index.html`（卸発注）、`photo-upload.html`（写真登録） | FLAT発注システム | `1IiGfGppjrIZfB-HjiLStAaLeKBumYXad1lxA1pmB_yJcImrT8nkxKgcz` | isamu.nakajima@gmail.com |
| `mentai-reservation/` | `mentai-reservation/*.html` | 明太F予約システム | `1FHP8csH7ZNz_XOPnxN3T1PaGssjN9q1xfquKUvtBvA11A3mRWPcb_iSU` | fullattable@gmail.com |
| `staff-skill/` | `shift-app/skill-form/index.html` | 無題のプロジェクト（スタッフ技能登録） | `17IduvvvfgS2wtNBI1IMvntJsVgpApD53HcjK2KUUWx0vPUB8KwOsCkLZ` | isamu.nakajima@gmail.com |

## 使い方（clasp）

```powershell
# 初回だけ
npm install -g @google/clasp
clasp login

# 本番のコードをGASから取ってくる（GASエディタで誰かが直したときなど）
cd gas\mentai-reservation
clasp pull

# このフォルダのコードをGASに上げる
clasp push
```

- `.clasp.json`（スクリプトIDが書いてあるファイル）はコミットしてよい
- `.clasprc.json`（clasp のログイン情報）は **絶対にコミットしない**（`.gitignore` 済み。通常はユーザーのホームフォルダにできる）
- `clasp push` はコードを上げるだけで、ウェブアプリのURLは変わらない。本番に反映するには「デプロイを管理」で既存のデプロイを新しいバージョンに更新する（新しいデプロイを作るとURLが変わるので注意）

## 秘密情報の置き場所

キー・トークン・合言葉・PINは、コードに書かずにスクリプトプロパティ（またはスプレッドシートの設定シート）に置きます。

| フォルダ | 秘密情報の種類 | 置き場所 |
|---|---|---|
| `delivery-slip/` | Gemini APIキー | スクリプトプロパティ `GEMINI_API_KEY` |
| `kitchen-layout/` | 同期用の合言葉 | スクリプトプロパティ `ACCESS_TOKEN`（今回コードから移した） |
| `wholesale-order/` | LINEのチャネルアクセストークン | スプレッドシートの設定シート（`LINE_TOKEN`） |
| `mentai-reservation/` | LINEのチャネルアクセストークン・チャネルシークレット・スタッフPIN | スクリプトプロパティ `CHANNEL_ACCESS_TOKEN` / `CHANNEL_SECRET` / `STAFF_PIN` |
| `staff-skill/` | （今は秘密情報を使っていない。LINE通知を足すときは設定シートの `LINE_CHANNEL_ACCESS_TOKEN` を使う予定） | — |

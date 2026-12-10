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
| `mentai-reservation/`（**移動済み・ここでは編集しない**） | 画面・GASとも新リポジトリ `FULLATTABLE/mentai-reservation`（画面は https://fullattable.com/mentai-reservation/ ）で管理 | 明太F予約システム | `1FHP8csH7ZNz_XOPnxN3T1PaGssjN9q1xfquKUvtBvA11A3mRWPcb_iSU` | fullattable@gmail.com |
| `staff-skill/` | `shift-app/skill-form/index.html` | 無題のプロジェクト（スタッフ技能登録） | `17IduvvvfgS2wtNBI1IMvntJsVgpApD53HcjK2KUUWx0vPUB8KwOsCkLZ` | isamu.nakajima@gmail.com |

## リリースの流れ

会社全体の手順書「GitHubにコミットしてからリリースする手順」に沿っています。迷ったら手順書を見てください。

**ルール**
- 本番に出すのは、GitHub の `main` に入ったコードだけ
- `main` に直接プッシュしない。必ずブランチ → PR → マージを通す
- PRは記録を残すためのもので、承認待ちにはしない。中身を確かめて**自分でマージ**してよい（見てほしいときだけピコに確認を頼む）
- **矢吹さんに声をかけるのは、次の3つのときだけ**
  - URLが変わる「新しいデプロイ」をするとき
  - 合言葉・トークンなど秘密の値を変えるとき
  - 本番スプレッドシートの構造（列・タブ・保護）を変えるとき
- GASエディタだけを直して済ませない。PRがマージされる前に `clasp push` しない
- デプロイ（ウェブアプリの更新）は、本番の動きを変えるときだけ
- PCの `Documents\flat-gas` フォルダは使わない（古い合言葉が残っているため）
- 本番のシートや旧タブ、保護を、許可なく触る・外さない
- 本番スプレッドシートの構造（列・タブ・保護）を、矢吹さんに相談なく変えない

### 準備（初回だけ）

```powershell
npm install -g @google/clasp
clasp login          # isamu.nakajima@gmail.com でログイン
cd $HOME\Documents
git clone https://github.com/FULLATTABLE/baba-flat-order.git
```

### 毎回の手順（例：明太フランス予約を直す）

```powershell
# 1. main を最新にして、作業用のブランチを切る（名前は feature/変更内容 で任意）
cd $HOME\Documents\baba-flat-order
git checkout main
git pull
git checkout -b feature/mentai-xxx

# 2. GASの今のコードを取ってきて、GASエディタ側で誰かが直していないか確かめる
cd gas\mentai-reservation
clasp pull
git status           # 何も変わっていなければOK。変わっていたら、エディタで直接直された分なので、その分を先にコミットしてから作業する

# 3. gas/ 以下を直してコミットし、ブランチをプッシュする（main にはプッシュしない）
git add .
git commit -m "明太: ○○を修正"
git push -u origin feature/mentai-xxx
#   → GitHubで「Compare & pull request」→ 基準を main にしてPRを作る（何を変えたか・動かし方を書く）
#   → 差分を見直して、問題がなければ自分で main にマージする
#     （ピコに確認を頼んだときは、指摘を直してからマージ）

# 4. マージされたら、main を最新にしてから、対象フォルダで clasp push
cd $HOME\Documents\baba-flat-order
git checkout main
git pull
cd gas\mentai-reservation
clasp push
```

### 5. デプロイ（本番の動きを変えるときだけ）

`clasp push` はGASのコードを上げるだけで、ウェブアプリのURLも、公開中の動きも変わりません。本番の動きを変えるときだけ、

1. GASエディタの「デプロイ」→「デプロイを管理」
2. 今使っているデプロイの鉛筆アイコン → バージョン「新バージョン」→「デプロイ」（URLはそのまま）

- URLが変わる「新しいデプロイ」は、**矢吹さんに相談してから**にする（画面側やLIFFの登録も変える必要が出るため）
- コードを上げただけで、本番の動きをまだ変えない場合は、デプロイの更新はしない
- 実行ユーザーは、そのGASのオーナーのアカウントで行う（例：明太フランス予約は fullattable@gmail.com）

### 6. 画面から動作を確認する

発注、納品書、予約など、実際の画面から登録や保存が通ることを確かめます。

### 困ったとき・元に戻すとき

トラブルが起きたら、**まず元に戻してから**、矢吹さんかピコに知らせてください。

- **GASを元に戻す**：問題のあった変更を取り消すPR（revert）を出して `main` を前の状態に戻し、マージ後に `clasp push`。必要なら既存のデプロイを「新バージョン」で更新する
- 画面（GitHub Pages）も同じく、取り消すPR（revert）をマージすれば前の画面に戻る
- `main` を手元だけで書き換えない。URLが変わる戻し方は、矢吹さんに相談する

### 注意
- `.clasp.json`（スクリプトIDが書いてあるファイル）はコミットしてよい
- `.clasprc.json`（clasp のログイン情報）は **絶対にコミットしない**（`.gitignore` 済み。通常はユーザーのホームフォルダにできる）
- APIキー・トークン・パスワード・合言葉・PINは、コードに書かず下の置き場所に入れる。**値そのものは、コードにもチャットにも書かない**

## 秘密情報の置き場所

キー・トークン・合言葉・PINは、コードに書かずにスクリプトプロパティ（またはスプレッドシートの設定シート）に置きます。

| フォルダ | 秘密情報の種類 | 置き場所 |
|---|---|---|
| `delivery-slip/` | Gemini APIキー | スクリプトプロパティ `GEMINI_API_KEY` |
| `kitchen-layout/` | 同期用の合言葉 | スクリプトプロパティ `ACCESS_TOKEN`（今回コードから移した） |
| `wholesale-order/` | LINEのチャネルアクセストークン | スプレッドシートの設定シート（`LINE_TOKEN`） |
| `mentai-reservation/`（新リポジトリで管理） | LINEのチャネルアクセストークン・チャネルシークレット・スタッフPIN | スクリプトプロパティ `CHANNEL_ACCESS_TOKEN` / `CHANNEL_SECRET` / `STAFF_PIN` |
| `staff-skill/` | （今は秘密情報を使っていない。LINE通知を足すときは設定シートの `LINE_CHANNEL_ACCESS_TOKEN` を使う予定） | — |

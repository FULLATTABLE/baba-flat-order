# このリポジトリで作業するときのルール

FLAT（株式会社FULL AT TABLE）の業務システムのリポジトリです。
画面は GitHub Pages（https://fullattable.github.io/baba-flat-order/ ）、裏側は Google Apps Script（GAS）で動いています。
詳しい手順は `gas/README.md` と、会社の手順書「GitHubにコミットしてからリリースする手順」にあります。食い違ったら手順書が優先です。

## 明太フランス予約は別のリポジトリに移動しました（2026-12-08）

- 画面もGASも **`FULLATTABLE/mentai-reservation`**（非公開）で管理します。このリポジトリの `mentai-reservation/` と `gas/mentai-reservation/` は旧版なので、**編集しません**（あとで削除予定）
- 画面の本番は、さくらの `https://fullattable.com/mentai-reservation/`。LIFFのエンドポイントもここです。新リポジトリの `main` にマージすると、GitHub Actions が自動でさくらへ配信します（GitHub Pages ではありません）
- 明太フランス予約の変更は、新リポジトリで、ブランチ→PR→中島さんがマージの流れで行います

## 一番大切なルール

- 本番に出すのは、GitHub の `main` に入ったコードだけ
- `main` に直接コミット・プッシュしない。必ず作業ブランチ（例：`feature/変更内容`）を切って、`main` 向けのプルリクエスト（PR）を出す
- PRは記録用。承認待ちにしない。マージは中島さん（isamunakajima-svg）が自分で行う。Claude はPRを出すところまでで、勝手にマージしない
- PRの説明には、何を変えたか・動かし方・確認してほしい点を書く

## 矢吹さんに声をかける（相談・連絡する）のは、次の3つのときだけ

1. URLが変わる「新しいデプロイ」をするとき
2. 合言葉・トークン・APIキーなど、秘密の値を変えるとき
3. 本番スプレッドシートの構造（列・タブ・保護）を変えるとき

## 画面（HTML）

- このリポジトリの画面（卸発注など）は、ブランチで直して PR → マージされると GitHub Pages が自動で更新される
- LIFF のエンドポイントURLは `fullattable.github.io/baba-flat-order/...`。ファイルの場所やファイル名を変えるときは、LIFF の設定も変える必要があるので先に伝える
- **明太フランス予約の画面は、ここではありません**。`FULLATTABLE/mentai-reservation` で管理し、さくら（https://fullattable.com/mentai-reservation/ ）へ自動配信されます（GitHub Pages ではありません）。このリポジトリの `mentai-reservation/` は旧版なので、編集しません

## GAS（`gas/` 以下）

- 5つのGASが `gas/<フォルダ>` にある（対応表・スクリプトID・オーナーは `gas/README.md`）
- 直す前に、そのフォルダで `clasp pull` して、GASエディタ側で直された分がないか確かめる（差分があれば先にコミット）
- GASエディタだけを直して済ませない。PRがマージされる前に `clasp push` しない
- マージ後に、`main` を最新にしてから、対象フォルダで `clasp push`
- 本番の動きを変えるときだけ、「デプロイを管理」→ 既存のデプロイを「新バージョン」で更新（URLはそのまま）。「新しいデプロイ」は作らない（作るなら矢吹さんに相談）
- clasp は中島さんのPC（Windows・PowerShell）で動かす。PCの `Documents\baba-flat-order` がこのリポジトリ。古い `Documents\flat-gas` はもう無い・使わない
- コードは丸ごと差し替えられる完全なファイルで渡す（部分的な抜き出しではなく）

## 秘密情報

- APIキー・トークン・パスワード・合言葉・PIN を、コードに書かない。スクリプトプロパティ（またはスプレッドシートの設定シート）に置き、コードからは `PropertiesService` などで読む
- 値そのものは、コード・PR・チャットのどこにも書かない
- `.clasprc.json`（clasp のログイン情報）は絶対にコミットしない（`.gitignore` 済み）。`.clasp.json` はコミットしてよい
- このリポジトリは公開。画面側（HTML）に書いたものは誰でも読める前提で考える

## アカウント

- 新しいスプレッドシートやGASは、会社のアカウント（fullattable@gmail.com）で作る。個人アカウントでは作らない
- 業務のソースは組織 FULLATTABLE のリポジトリに置く。個人のリポジトリには置かない

## トラブルのとき

- まず元に戻す（取り消すPR＝revert を出してマージ。GASはそのあと `clasp push`、必要ならデプロイを「新バージョン」で更新）
- 戻したら、矢吹さんかピコに知らせる
- `main` を手元だけで書き換えない

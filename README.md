# baba-flat-order

FLAT（株式会社FULL AT TABLE）の **卸の発注システム** のリポジトリです。
作業のルールは `CLAUDE.md`、GASの扱いは `gas/README.md` を見てください。

## このリポジトリに残るもの

| 場所 | 内容 |
|---|---|
| `index.html` | 卸の発注（LIFF） |
| `photo-upload.html` | 商品写真登録（LIFF） |
| `gas/wholesale-order/` | 上の2つの裏側のGAS（FLAT発注システム） |

## 別のリポジトリへ移った画面（2026-12-08）

システムごとにリポジトリを分けました。コピー元はこのリポジトリのコミット `7aad916` です。

| 画面 | このリポジトリでの場所 | 移った先 |
|---|---|---|
| 厨房レイアウト | `flat-kitchen-layout/`、`gas/kitchen-layout/` | [FULLATTABLE/flat-kitchen-layout](https://github.com/FULLATTABLE/flat-kitchen-layout) |
| シフトアプリ（スタッフ技能登録） | `shift-app/`、`gas/staff-skill/` | [FULLATTABLE/flat-shift-app](https://github.com/FULLATTABLE/flat-shift-app) |
| 納品書の読み取り | `delivery-slip/`、`gas/delivery-slip/` | [FULLATTABLE/flat-delivery-slip](https://github.com/FULLATTABLE/flat-delivery-slip) |
| 明太フランス予約 | `mentai-reservation/`、`gas/mentai-reservation/` | 別のリポジトリで独立済み（今回の分割の対象外） |

### 注意：移した画面のファイルは、まだここにあります

- **今動いている画面は、まだこのリポジトリの GitHub Pages（https://fullattable.github.io/baba-flat-order/ ）から出ています。** LIFF のエンドポイントURLや、各店舗のホーム画面アイコンもこちらを指しています。
- そのため、移した画面のファイルは、まだ消していません。消すと画面が止まります。
- 消すのは、画面をさくらへ移したあと、矢吹さんのOKをもらってから、別のPRで行います。
- それまでの間に移した画面を直すときは、どちらで直すか先に決めてください（両方に同じ修正が必要になることがあります）。

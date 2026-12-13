# スタッフハブ（段階1）

スタッフが見るのはこのアプリだけ。Notion・Slack・スプレッドシートは裏側の倉庫。

準備の手順は **[SETUP.md](SETUP.md)**（伊藤さん用）。

## 構成

```
スマホ（PWA）── Next.js（Vercel）── Supabase（ログイン・写し・ログ・利用額）
                     │
                     ├─ Notion：数分ごとに変わった分だけ読む／書き込みは順番待ち（notion_queue）で1件ずつ
                     ├─ Slack ：#アプリ記録 に記録を書く／管理者チャンネルの Claude 定期投稿を読むだけ
                     ├─ Claude：claude-haiku-5-5（段階1は「小さくして今日やる」の案だけ）
                     └─ 通知  ：Web Push（lib/notify に差し込み口。LINE に差し替え可）
```

## 決まりごと（伊藤さんの回答 2026-12-13）

| 項目 | 決まり |
|---|---|
| 今日やること | 自分が担当・未完了・（実行日が今日以前 または 期日が今日以前） |
| 止まっている | 期日を過ぎた。A/B/C を選んだ日は数えず、翌日から数え直す |
| 自動の知らせ | 止まり2日 → 小林さん、3日 → 伊藤さん（同じ止まりには1回だけ） |
| 延期 | 2回まで。3回目は小林さんへ相談が入る |
| 完了 | ステータス=完了・完了日=今日。依頼者が本人以外なら報告（アプリ内＋#アプリ記録） |
| 次のタスクへのつなぎ | 段階2で AI が案を出す（段階1は完了にするだけ） |
| Slack の記録 | #アプリ記録（C0CS879QLQ4）。テスト中はメンションしない |

Notion の欄の名前は `lib/config.ts` の `PROP` に集めてあります（スキーマを読んで合わせたもの）。

## ファイル

| パス | 役割 |
|---|---|
| `lib/rules.ts` | 今日の並び・止まりの日数・延期・知らせの判定（純粋な関数） |
| `lib/access.ts` | 役割ごとに見える範囲（AI に渡すデータもここで絞る） |
| `lib/services/actions.ts` | 完了・A/B/C・元に戻す |
| `lib/services/queue.ts` | Notion への書き込み（順番待ち・やり直し5回まで） |
| `lib/services/sync.ts` | Notion → 写し |
| `lib/services/daily.ts` | 毎朝の通知・自動の知らせ |
| `lib/services/digests.ts` | 今の Slack 通知をアプリにも出す |
| `lib/ai.ts` | Claude 呼び出し・利用額の記録・上限の知らせ |
| `lib/notify/` | 通知の差し込み口（Web Push） |
| `lib/store/` | 保管場所（Supabase／お試し用メモリ） |
| `supabase/migrations/0001_init.sql` | 表の作り |
| `app/` | 画面（今日・話す・ふり返り・管理画面・/setup）と API |

## 開発

```bash
npm install
npm test           # 自動テスト（本物の Notion・Slack にはさわらない）
npm run dev        # 環境変数なしなら「お試しモード」（ダミーデータ）で起動
```

定期処理（`vercel.json`）：Notion 取り込み 5分ごと／書き込み 毎分／Slack 通知 10分ごと／朝の通知 7:00（日本時間）。

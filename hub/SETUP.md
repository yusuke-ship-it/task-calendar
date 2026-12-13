# スタッフハブ 準備の手順（伊藤さん用）

全部で7つあります。**1つ終わるごとに Claude に「手順◯できた」と伝えてください。** 次の手順へ進む前に、画面を見ながら一緒に確認します。

秘密の値（キー・トークン）は、**チャットには貼らないでください。** 手順7で、Vercel の画面に直接貼り付けます。
それまでは、メモアプリなど伊藤さんの手元に一時的に控えておいてください。

| # | やること | 目安 |
|---|---|---|
| 1 | Supabase（データの保管場所）を作る | 10分 |
| 2 | Notion の連携キーを作る | 5分 |
| 3 | Slack のアプリを作る | 10分 |
| 4 | Claude の API キーを作る | 5分 |
| 5 | Vercel（アプリの置き場）を作る | 10分 |
| 6 | 通知用の秘密の値を作る | 2分 |
| 7 | Vercel に値を貼り付けて公開する | 10分 |

---

## 手順1｜Supabase を作る

1. https://supabase.com を開き、右上の **Start your project** → GitHub でログイン
2. **New project** を押す
   - Name: `staff-hub`
   - Database Password: **Generate a password** を押す（この値は今回使いません。控えなくても大丈夫です）
   - Region: **Northeast Asia (Tokyo)**
3. **Create new project** を押し、1〜2分待つ
4. 左のメニュー **SQL Editor** → **New query**
5. GitHub のこのリポジトリの `hub/supabase/migrations/0001_init.sql` の中身を全部コピーして貼り付け、右下の **Run**
   - 「Success. No rows returned」と出ればOK
   - 続けて **New query** で `hub/supabase/migrations/0002_grants.sql` の中身も貼り付けて **Run**（アプリから表を読み書きする許可。新しいプロジェクトでは自動で付かないため）
6. ログイン用メールは、あとで「Gmail から送る設定」をしてから文面を変えます（無料のままだと1時間に2通しか送れず、文面も変えられないため）。手順は下の「メールを Gmail から送る」を参照
7. 左下の **Project Settings** → **API**（または Data API / API Keys）で、次の3つを控える
   - Project URL（`https://xxxx.supabase.co`）
   - `anon` `public` キー
   - `service_role` キー（**秘密**。人に見せない）

✅ 確認：SQL Editor の左の **Table Editor** に `profiles` `tasks` などの表が並んでいる

> 補足：Supabase の無料プランは、ログイン用メールを1時間に数通しか送れません。4人の試験運用なら足ります。50人に広げるときに、メール送信の設定を一緒に見直します。

---

## 手順2｜Notion の連携キーを作る

1. https://www.notion.so/profile/integrations を開く → **New integration**（新しいインテグレーション）
2. 入力する
   - 名前: `スタッフハブ`
   - ワークスペース: 整骨院運営のワークスペース
   - 種類: Internal（内部）
3. 作ったあと **Configuration（設定）** タブで、次のようにして **Save**

   | 項目 | 設定 |
   |---|---|
   | Read content（コンテンツを読み取る） | ✅ オン |
   | Update content（コンテンツを更新） | ✅ オン（完了にするため） |
   | Insert content（コンテンツを挿入） | ✅ オン（「小さくして今日やる」で作るため） |
   | User information | **Read user information including email addresses** |

4. **Secrets** タブの Internal Integration Secret を **Show → Copy** して控える（**秘密**）
5. Notion で **【テスト用】スタッフハブ タスクDB** を開く（Claude が作った、伊藤さんだけが見られる表です）
6. 右上の **•••** → **接続（Connections）** → `スタッフハブ` を選ぶ

✅ 確認：テスト用の表の ••• → 接続 に `スタッフハブ` が出ている

> 本番の 📋タスクDB には、**まだ接続しないでください。** テストで問題がないと確認してから、伊藤さんの合図で切り替えます。

---

## 手順3｜Slack のアプリを作る

1. https://api.slack.com/apps を開く → **Create New App** → **From a manifest**
2. ワークスペース「整骨院運営」を選ぶ
3. 形式で **YAML** を選び、中身を全部消して次を貼り付ける → **Next** → **Create**
   ```yaml
   display_information:
     name: スタッフハブ
     description: スタッフハブアプリの記録係
   features:
     bot_user:
       display_name: staff-hub   # 英小文字のみ（日本語だとエラー）
       always_online: true
   oauth_config:
     scopes:
       bot:
         - chat:write
         - channels:history
         - channels:read
         - groups:history
         - groups:read
   settings:
     org_deploy_enabled: false
     socket_mode_enabled: false
     token_rotation_enabled: false
   ```
4. 左のメニュー **Install App** → **Install to 整骨院運営** → **許可する**
5. 表示された **Bot User OAuth Token**（`xoxb-` で始まる）を控える（**秘密**）
6. Slack を開き、次の5つのチャンネルで、それぞれ `/invite @staff-hub` と送る
   - 管理者チャンネルと #運営委員会 は鍵付きなので、権限に groups:history と groups:read が必要です（上の設定に入っています）
   - #アプリ記録（Claude が作りました）
   - #横須賀管理者 ／ #白山管理者 ／ #アクティブレスト管理者 ／ #運営委員会

✅ 確認：5つのチャンネルに「スタッフハブ が参加しました」と出ている

> スタッフハブは、管理者チャンネルでは**読むだけ**です。書き込むのは #アプリ記録 だけです。今の通知（変化の感知・プランの追跡）はそのまま止めません。

---

## 手順4｜Claude の API キーを作る

1. https://platform.claude.com を開いてログイン（claude.ai とは別のアカウントの場合があります）
2. 左のメニュー **API Keys** → **Create Key**
   - 名前: `staff-hub`
3. 表示されたキー（`sk-ant-` で始まる）を控える（**秘密**。この画面を閉じると二度と表示されません）
4. 念のため **Limits**（使用上限）で、月の上限を **$100** にしておく

> アプリ側でも「今月の利用額」を管理画面に出し、8割を超えたら伊藤さんに通知します。上限に達すると AI の案だけ止まり、ほかの機能はそのまま動きます。
> 段階1で AI を使うのは「A. 小さくして今日やる」の案を出すときだけなので、1回あたり0.1円以下の見込みです。

---

## 手順5｜Vercel を作る

1. https://vercel.com を開き **Sign Up** → **Continue with GitHub**
2. プランは **Pro** を選ぶ（毎分の自動処理を動かすため。月 $20 程度）
3. **Add New… → Project** → リポジトリ `task-calendar` の **Import**
4. 設定画面で
   - **Root Directory** の **Edit** を押し、`hub` を選ぶ
   - Framework Preset が **Next.js** になっていることを確認
5. そのまま **Deploy** を押す（まだ設定がないので「お試しモード」で起動します）

✅ 確認：`https://〇〇.vercel.app` が開き、「お試しモードです」と出る

---

## 手順6｜通知用の秘密の値を作る

1. 手順5の URL の後ろに `/setup` を付けて開く（例 `https://〇〇.vercel.app/setup`）
2. **値を作る** を押す
3. 出てきた3つの値（`NEXT_PUBLIC_VAPID_PUBLIC_KEY`・`VAPID_PRIVATE_KEY`・`CRON_SECRET`）を、手順7で貼り付ける
   - この値は伊藤さんのブラウザの中だけで作られ、どこにも送られません

---

## 手順7｜Vercel に値を貼り付けて公開する

Vercel のプロジェクト → **Settings** → **Environment Variables** で、次を1つずつ追加します（Environment はすべてにチェック）。

| 名前（Key） | 値（Value） |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | 手順1の Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 手順1の anon キー |
| `SUPABASE_SERVICE_ROLE_KEY` | 手順1の service_role キー |
| `OWNER_EMAIL` | 伊藤さんのログイン用メールアドレス |
| `NOTION_TOKEN` | 手順2の Secret |
| `NOTION_TASK_DATA_SOURCE_ID` | `435fec5b-a75e-8196-86fd-000b3c0df078`（テスト用の表） |
| `SLACK_BOT_TOKEN` | 手順3の `xoxb-` トークン |
| `SLACK_LOG_CHANNEL_ID` | `C0CS879QLQ4`（#アプリ記録） |
| `ANTHROPIC_API_KEY` | 手順4のキー |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | 手順6 |
| `VAPID_PRIVATE_KEY` | 手順6 |
| `VAPID_SUBJECT` | `mailto:` のあとに伊藤さんのメールアドレス |
| `CRON_SECRET` | 手順6 |

全部入れたら **Deployments** → いちばん上の **•••** → **Redeploy**

最後に Supabase に戻り、**Authentication** → **URL Configuration** の **Site URL** に、Vercel のアプリの URL（`https://〜.vercel.app`）を入れて **Save**（ログインのリンクを押したときの戻り先です）

✅ 確認：URL を開くとメールアドレスの入力画面が出る

---

## そのあと（Claude と一緒にやります）

1. 伊藤さんがスマホでログイン（メールのリンクを押す）→ ホーム画面に追加
   - iPhone のホーム画面アプリは Safari とログイン状態が別になることがあります。うまく入れないときは、メール送信サービス（SMTP）をつないで「6桁の数字」のメールに切り替えます
2. 管理画面の「利用者」で、伊藤さん自身に Notion の人をつなぐ
3. 試験運用の残り3人（小林さん＋2名）を追加し、止まりの知らせ先（2日=小林さん、3日=伊藤さん）を設定
4. 「今日」でテストのタスクを完了 → Notion のテスト用の表が完了になるのを確認
5. 問題なければ、伊藤さんの合図で本番の 📋タスクDB に切り替え

### iPhone のホーム画面に置く方法

1. **Safari** で URL を開く（Chrome ではなく Safari）
2. 下の **共有ボタン（□に↑）** → **ホーム画面に追加** → **追加**
3. ホーム画面のアイコンから開き、ログインする
4. 「通知をオンにする」を押して **許可**

Android は Chrome で開き、右上の **⋮** → **ホーム画面に追加** です。


---

## メールを Gmail から送る（試験運用の前に）

Supabase 標準のメールは1時間に2通までで、文面（6桁の数字）も変えられないため、伊藤さんの Google アカウントから送る。

1. https://myaccount.google.com/apppasswords で、アプリ名 `staff-hub` のアプリ パスワード（16文字）を作る（2段階認証が必要）
2. Supabase → Authentication → **SMTP Settings**（Emails → SMTP）で Enable Custom SMTP をオンにし、
   送信元 `yusuke@110yusuke1018.com`・送信者名 `スタッフハブ`・Host `smtp.gmail.com`・Port `587`・Username は同じメール・Password は 1 のアプリ パスワード → Save
   - 「個人メール向けのプロバイダー」という注意が出るが、ログインのメールだけなので問題ない
3. Authentication → **Rate Limits** の「Rate limit for sending emails」を `30`
4. Authentication → **Emails → Templates → Magic link or OTP** の件名を `スタッフハブのログイン`、本文を次にする
   ```html
   <h2>スタッフハブのログイン</h2>
   <p>アプリに、次の数字を入れてください。</p>
   <p style="font-size:32px;letter-spacing:4px"><b>{{ .Token }}</b></p>
   <p style="color:#666">パソコンで開いている場合は、<a href="{{ .ConfirmationURL }}">こちらを押して</a>ログインすることもできます。</p>
   <p style="color:#666">心当たりがない場合は、このメールは無視してください。</p>
   ```

-- スタッフハブ 段階1 のデータの表
-- Supabase の「SQL Editor」に貼り付けて Run するだけで作られます。
-- すべての表は「行レベルのセキュリティ」を有効にし、ルールを1つも置きません。
-- → スマホから直接は読み書きできず、サーバー（アプリの裏側）だけが読み書きします。
--   見える範囲の判定はサーバー側の lib/access.ts で一か所にまとめています。

create extension if not exists pgcrypto;

create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null,
  email text unique,
  role text not null check (role in ('reception','therapist','director','executive','owner')),
  clinic text not null check (clinic in ('横須賀','白山','アクティブレスト','全社')),
  notion_user_id text unique,
  slack_user_id text,
  login_enabled boolean not null default true,
  created_at timestamptz not null default now()
);

-- Notion タスクの写し
create table if not exists tasks (
  id text primary key,
  title text not null default '',
  status text not null default '',
  do_date date,
  due_date date,
  done_date date,
  assignees text[] not null default '{}',
  requesters text[] not null default '{}',
  ball_holders text[] not null default '{}',
  clinic text,
  priority text,
  time_slot text,
  rank text,
  next_step text,
  url text,
  last_edited timestamptz not null default now(),
  trashed boolean not null default false,
  synced_at timestamptz not null default now()
);
create index if not exists tasks_assignees_idx on tasks using gin (assignees);
create index if not exists tasks_requesters_idx on tasks using gin (requesters);
create index if not exists tasks_status_idx on tasks (status);

-- アプリ側だけで持つタスクの状態（延期回数・止まりの知らせ済みなど）
create table if not exists task_states (
  task_id text primary key,
  postpone_count int not null default 0,
  last_action_date date,
  last_action_kind text,
  escalated1_for date,
  escalated2_for date,
  consulted_at timestamptz
);

-- Notion への書き込み待ち（順番に1件ずつ書く）
create table if not exists notion_queue (
  id uuid primary key default gen_random_uuid(),
  task_id text not null,
  op jsonb not null,
  status text not null default 'pending' check (status in ('pending','done','failed')),
  attempts int not null default 0,
  last_error text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists notion_queue_pending_idx on notion_queue (status, created_at);

-- アプリ内のお知らせ
create table if not exists inbox (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  task_id text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists inbox_profile_idx on inbox (profile_id, created_at desc);

-- 操作ログ（誰が・いつ・何を変えたか）
create table if not exists audit_log (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  actor_id uuid references profiles(id) on delete set null,
  actor_name text not null,
  action text not null,
  target text,
  detail jsonb
);
create index if not exists audit_log_at_idx on audit_log (at desc);

-- AI の利用額
create table if not exists ai_usage (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  profile_id uuid references profiles(id) on delete set null,
  model text not null,
  purpose text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cache_read_tokens int not null default 0,
  cache_write_tokens int not null default 0,
  cost_usd numeric(12,6) not null default 0
);
create index if not exists ai_usage_at_idx on ai_usage (at);

-- スマホ通知の宛先
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 今の Slack 通知（変化の感知・プランの追跡など）の写し
create table if not exists digests (
  id text primary key,
  channel_id text not null,
  clinic text not null,
  posted_at timestamptz not null,
  title text not null,
  body text not null default ''
);
create index if not exists digests_posted_idx on digests (posted_at desc);

-- 設定と同期の記録
create table if not exists kv (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table profiles enable row level security;
alter table tasks enable row level security;
alter table task_states enable row level security;
alter table notion_queue enable row level security;
alter table inbox enable row level security;
alter table audit_log enable row level security;
alter table ai_usage enable row level security;
alter table push_subscriptions enable row level security;
alter table digests enable row level security;
alter table kv enable row level security;

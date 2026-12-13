// 設定値はすべてここに集める（秘密の値は環境変数からだけ読む）

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '',
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '',
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
  notionToken: process.env.NOTION_TOKEN ?? '',
  notionTaskDataSourceId: process.env.NOTION_TASK_DATA_SOURCE_ID ?? '',
  slackBotToken: process.env.SLACK_BOT_TOKEN ?? '',
  slackLogChannelId: process.env.SLACK_LOG_CHANNEL_ID ?? '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? '',
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
  cronSecret: process.env.CRON_SECRET ?? '',
  ownerEmail: (process.env.OWNER_EMAIL ?? '').trim().toLowerCase(),
};

/** 本番の Notion タスクDB。これを指しているときだけ「本番」扱い */
export const PRODUCTION_TASK_DATA_SOURCE_ID = 'eca3d5bc-0197-4efe-ad23-558d67ac863b';

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === '1' || !env.supabaseUrl;
}

export function isProductionNotion(): boolean {
  return env.notionTaskDataSourceId.replace(/-/g, '') === PRODUCTION_TASK_DATA_SOURCE_ID.replace(/-/g, '');
}

/** Notion の欄の名前（スキーマを読んで合わせたもの）。変わったらここだけ直す */
export const PROP = {
  title: 'タスク名',
  status: 'ステータス',
  assignee: '担当者',
  requester: '依頼者（観測者）',
  ballHolder: 'ボール保持者',
  doDate: '実行日',
  dueDate: '期日',
  doneDate: '完了日',
  clinic: '拠点',
  priority: '優先度',
  timeSlot: '時間帯',
  rank: '順位',
  nextStep: '次の一手',
  prevTask: '前のタスク',
  origin: '発生元',
} as const;

export const STATUS = {
  done: '完了',
  wontDo: 'やらない',
  planned: '予定',
  inProgress: '進行中',
} as const;

export const CLOSED_STATUSES: string[] = [STATUS.done, STATUS.wontDo];

/** 拠点（Notion の選択肢）と表示名 */
export const CLINICS = ['横須賀', '白山', 'アクティブレスト', '全社'] as const;
export type Clinic = (typeof CLINICS)[number];
export const CLINIC_LABEL: Record<string, string> = {
  横須賀: '横須賀',
  白山: '白山',
  アクティブレスト: '金沢文庫',
  全社: '全社',
};

/** 今の Slack 通知が出ているチャンネルと拠点の対応 */
export const DIGEST_CHANNELS: { id: string; name: string; clinic: Clinic }[] = [
  { id: 'C0C4WLT1BTL', name: '#横須賀管理者', clinic: '横須賀' },
  { id: 'C0C5R5R8W4Q', name: '#白山管理者', clinic: '白山' },
  { id: 'C0C4RMU2T6H', name: '#アクティブレスト管理者', clinic: 'アクティブレスト' },
  { id: 'C0C4YNVGJL9', name: '#運営委員会', clinic: '全社' },
];

/** Slack 上の主な人（初期値。設定画面で変えられる） */
export const SLACK_USERS = {
  ito: 'U0C50CCFHHS',
  kobayashi: 'U0C4WQ26BA6',
};

/** AI の料金（1M トークンあたりのドル）。2026-11 時点の公表価格 */
export const AI_MODELS = {
  light: 'claude-haiku-5-5',
  heavy: 'claude-sonnet-5-5',
} as const;
export const AI_PRICE_PER_MTOK: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
};

/** 既定の設定（管理画面で上書きできる） */
export const DEFAULT_SETTINGS = {
  monthlyBudgetUsd: 100,
  budgetAlertRatio: 0.8,
  workdays: [1, 2, 3, 4, 5] as number[], // 0=日 … 6=土
  postponeLimit: 2,
  escalateDays1: 2, // 止まり2日 → 小林さん
  escalateDays2: 3, // 止まり3日 → 伊藤さん
  slackTestMode: true, // テスト中は Slack でメンションしない
};
export type AppSettings = typeof DEFAULT_SETTINGS & {
  escalate1ProfileId?: string;
  escalate2ProfileId?: string;
};

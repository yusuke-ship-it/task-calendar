// データの保管場所の「窓口」。本番は Supabase、お試し・テストはメモリ上。
import type { AppSettings } from '../config';
import type {
  AiUsage,
  AuditEntry,
  Digest,
  InboxItem,
  Profile,
  PushSub,
  QueueItem,
  QueueOp,
  Task,
  TaskState,
} from '../types';

export interface Store {
  // 人
  listProfiles(): Promise<Profile[]>;
  getProfile(id: string): Promise<Profile | null>;
  getProfileByAuthId(authUserId: string): Promise<Profile | null>;
  getProfileByNotionId(notionUserId: string): Promise<Profile | null>;
  upsertProfile(p: Omit<Profile, 'id'> & { id?: string }): Promise<Profile>;

  // タスクの写し
  listTasksForNotionUser(notionUserId: string): Promise<Task[]>;
  listOpenTasks(): Promise<Task[]>;
  getTask(id: string): Promise<Task | null>;
  upsertTasks(tasks: Task[]): Promise<void>;
  patchTask(id: string, patch: Partial<Task>): Promise<void>;
  deleteTask(id: string): Promise<void>;

  // アプリ側のタスク状態
  getTaskStates(ids: string[]): Promise<Map<string, TaskState>>;
  upsertTaskState(s: TaskState): Promise<void>;

  // Notion への書き込み待ち
  enqueue(taskId: string, op: QueueOp, createdBy: string | null): Promise<QueueItem>;
  listPendingQueue(limit: number): Promise<QueueItem[]>;
  listQueue(limit: number): Promise<QueueItem[]>;
  hasPendingFor(taskId: string): Promise<boolean>;
  markQueue(id: string, patch: Partial<Pick<QueueItem, 'status' | 'attempts' | 'lastError' | 'doneAt'>>): Promise<void>;
  /** create で仮IDだったものを本当のIDに付け替える */
  renameTaskId(tempId: string, realId: string): Promise<void>;

  // アプリ内のお知らせ
  addInbox(item: Omit<InboxItem, 'id' | 'createdAt' | 'readAt'>): Promise<InboxItem>;
  listInbox(profileId: string, limit: number): Promise<InboxItem[]>;
  markInboxRead(profileId: string, id: string): Promise<void>;

  // 操作ログ
  addAudit(e: Omit<AuditEntry, 'id' | 'at'>): Promise<void>;
  listAudit(limit: number): Promise<AuditEntry[]>;

  // AI 利用額
  addAiUsage(u: Omit<AiUsage, 'id' | 'at'>): Promise<void>;
  listAiUsageSince(isoFrom: string): Promise<AiUsage[]>;

  // スマホ通知の宛先
  addPushSub(s: Omit<PushSub, 'id'>): Promise<void>;
  listPushSubs(profileId: string): Promise<PushSub[]>;
  removePushSub(endpoint: string): Promise<void>;

  // Slack 通知の写し
  upsertDigests(d: Digest[]): Promise<void>;
  listDigestsSince(isoFrom: string): Promise<Digest[]>;

  // 設定・同期の記録
  getSettings(): Promise<AppSettings>;
  saveSettings(patch: Partial<AppSettings>): Promise<AppSettings>;
  getKv(key: string): Promise<string | null>;
  setKv(key: string, value: string): Promise<void>;
}

import type { Clinic } from './config';

export type Role = 'reception' | 'therapist' | 'director' | 'executive' | 'owner';
export const ROLE_LABEL: Record<Role, string> = {
  reception: '受付',
  therapist: '施術者',
  director: '院長',
  executive: '全社幹部',
  owner: 'オーナー',
};

export interface Profile {
  id: string;
  authUserId: string | null;
  name: string;
  email: string | null;
  role: Role;
  clinic: Clinic;
  notionUserId: string | null;
  slackUserId: string | null;
  loginEnabled: boolean; // false = アプリは使わないが、Slack の宛先などに使う人
  createdAt?: string;
}

/** Notion タスクの写し */
export interface Task {
  id: string; // Notion ページID
  title: string;
  status: string;
  doDate: string | null;
  dueDate: string | null;
  doneDate: string | null;
  assignees: string[]; // Notion ユーザーID
  requesters: string[];
  ballHolders: string[];
  clinic: string | null;
  priority: string | null;
  timeSlot: string | null;
  rank: string | null;
  nextStep: string | null;
  url: string | null;
  lastEdited: string;
  trashed: boolean;
}

/** アプリ側だけで持つタスクの状態 */
export interface TaskState {
  taskId: string;
  postponeCount: number;
  lastActionDate: string | null; // A/B/C を選んだ日（その日は「止まり」に数えない）
  lastActionKind: 'shrink' | 'handoff' | 'postpone' | 'consult' | null;
  escalated1For: string | null; // どの「止まり」の始まりに対して小林さんへ知らせたか
  escalated2For: string | null;
  consultedAt: string | null;
}

export type QueueOp =
  | { kind: 'complete'; doneDate: string }
  | { kind: 'reopen'; status: string }
  | { kind: 'reschedule'; date: string }
  | { kind: 'reassign'; notionUserId: string }
  | {
      kind: 'create';
      tempId: string;
      title: string;
      assignee: string;
      requesters: string[];
      date: string;
      clinic: string | null;
      prevTaskId: string | null;
      nextStep: string | null;
    }
  | { kind: 'trash' };

export interface QueueItem {
  id: string;
  taskId: string; // create のときは仮ID
  op: QueueOp;
  status: 'pending' | 'done' | 'failed';
  attempts: number;
  lastError: string | null;
  createdBy: string | null;
  createdAt: string;
  doneAt: string | null;
}

export type InboxKind = 'report' | 'escalation' | 'morning' | 'handoff' | 'consult' | 'budget' | 'info';
export interface InboxItem {
  id: string;
  profileId: string;
  kind: InboxKind;
  title: string; // 1行の結論
  body: string | null; // 奥にしまう詳細
  taskId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string | null; // null = 自動処理
  actorName: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown> | null;
}

export interface AiUsage {
  id: string;
  at: string;
  profileId: string | null;
  model: string;
  purpose: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
}

export interface PushSub {
  id: string;
  profileId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface Digest {
  id: string; // channel:ts
  channelId: string;
  clinic: string;
  postedAt: string;
  title: string;
  body: string;
}

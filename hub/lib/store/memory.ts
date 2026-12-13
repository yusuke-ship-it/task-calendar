// メモリ上の保管場所（お試しモード・自動テスト用）
import { randomUUID } from 'node:crypto';
import { CLOSED_STATUSES, DEFAULT_SETTINGS, type AppSettings } from '../config';
import type { AiUsage, AuditEntry, Digest, InboxItem, Profile, PushSub, QueueItem, QueueOp, Task, TaskState } from '../types';
import type { Store } from './types';

export class MemoryStore implements Store {
  profiles = new Map<string, Profile>();
  tasks = new Map<string, Task>();
  states = new Map<string, TaskState>();
  queue: QueueItem[] = [];
  inbox: InboxItem[] = [];
  audit: AuditEntry[] = [];
  ai: AiUsage[] = [];
  push: PushSub[] = [];
  digests = new Map<string, Digest>();
  settings: AppSettings = { ...DEFAULT_SETTINGS };
  kv = new Map<string, string>();

  async listProfiles() {
    return [...this.profiles.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  async getProfile(id: string) {
    return this.profiles.get(id) ?? null;
  }
  async getProfileByAuthId(authUserId: string) {
    return [...this.profiles.values()].find((p) => p.authUserId === authUserId) ?? null;
  }
  async getProfileByNotionId(notionUserId: string) {
    return [...this.profiles.values()].find((p) => p.notionUserId === notionUserId) ?? null;
  }
  async upsertProfile(p: Omit<Profile, 'id'> & { id?: string }) {
    const full: Profile = { ...p, id: p.id ?? randomUUID(), createdAt: p.createdAt ?? new Date().toISOString() };
    this.profiles.set(full.id, full);
    return full;
  }

  async listTasksForNotionUser(notionUserId: string) {
    return [...this.tasks.values()].filter(
      (t) => t.assignees.includes(notionUserId) || t.requesters.includes(notionUserId),
    );
  }
  async listOpenTasks() {
    return [...this.tasks.values()].filter((t) => !t.trashed && !CLOSED_STATUSES.includes(t.status));
  }
  async getTask(id: string) {
    return this.tasks.get(id) ?? null;
  }
  async upsertTasks(tasks: Task[]) {
    for (const t of tasks) this.tasks.set(t.id, { ...t });
  }
  async patchTask(id: string, patch: Partial<Task>) {
    const t = this.tasks.get(id);
    if (t) this.tasks.set(id, { ...t, ...patch });
  }
  async deleteTask(id: string) {
    this.tasks.delete(id);
  }

  async getTaskStates(ids: string[]) {
    const m = new Map<string, TaskState>();
    for (const id of ids) {
      const s = this.states.get(id);
      if (s) m.set(id, { ...s });
    }
    return m;
  }
  async upsertTaskState(s: TaskState) {
    this.states.set(s.taskId, { ...s });
  }

  async enqueue(taskId: string, op: QueueOp, createdBy: string | null) {
    const item: QueueItem = {
      id: randomUUID(),
      taskId,
      op,
      status: 'pending',
      attempts: 0,
      lastError: null,
      createdBy,
      createdAt: new Date().toISOString(),
      doneAt: null,
    };
    this.queue.push(item);
    return item;
  }
  async listPendingQueue(limit: number) {
    return this.queue.filter((q) => q.status === 'pending').slice(0, limit);
  }
  async listQueue(limit: number) {
    return [...this.queue].reverse().slice(0, limit);
  }
  async hasPendingFor(taskId: string) {
    return this.queue.some((q) => q.status === 'pending' && q.taskId === taskId);
  }
  async markQueue(id: string, patch: Partial<QueueItem>) {
    const q = this.queue.find((x) => x.id === id);
    if (q) Object.assign(q, patch);
  }
  async renameTaskId(tempId: string, realId: string) {
    const t = this.tasks.get(tempId);
    if (t) {
      this.tasks.delete(tempId);
      this.tasks.set(realId, { ...t, id: realId });
    }
    const s = this.states.get(tempId);
    if (s) {
      this.states.delete(tempId);
      this.states.set(realId, { ...s, taskId: realId });
    }
    for (const q of this.queue) if (q.taskId === tempId) q.taskId = realId;
    for (const i of this.inbox) if (i.taskId === tempId) i.taskId = realId;
  }

  async addInbox(item: Omit<InboxItem, 'id' | 'createdAt' | 'readAt'>) {
    const full: InboxItem = { ...item, id: randomUUID(), createdAt: new Date().toISOString(), readAt: null };
    this.inbox.push(full);
    return full;
  }
  async listInbox(profileId: string, limit: number) {
    return this.inbox
      .filter((i) => i.profileId === profileId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }
  async markInboxRead(profileId: string, id: string) {
    const i = this.inbox.find((x) => x.id === id && x.profileId === profileId);
    if (i) i.readAt = new Date().toISOString();
  }

  async addAudit(e: Omit<AuditEntry, 'id' | 'at'>) {
    this.audit.push({ ...e, id: randomUUID(), at: new Date().toISOString() });
  }
  async listAudit(limit: number) {
    return [...this.audit].reverse().slice(0, limit);
  }

  async addAiUsage(u: Omit<AiUsage, 'id' | 'at'>) {
    this.ai.push({ ...u, id: randomUUID(), at: new Date().toISOString() });
  }
  async listAiUsageSince(isoFrom: string) {
    return this.ai.filter((u) => u.at >= isoFrom);
  }

  async addPushSub(s: Omit<PushSub, 'id'>) {
    this.push = this.push.filter((p) => p.endpoint !== s.endpoint);
    this.push.push({ ...s, id: randomUUID() });
  }
  async listPushSubs(profileId: string) {
    return this.push.filter((p) => p.profileId === profileId);
  }
  async removePushSub(endpoint: string) {
    this.push = this.push.filter((p) => p.endpoint !== endpoint);
  }

  async upsertDigests(d: Digest[]) {
    for (const x of d) this.digests.set(x.id, x);
  }
  async listDigestsSince(isoFrom: string) {
    return [...this.digests.values()].filter((d) => d.postedAt >= isoFrom).sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  }

  async getSettings() {
    return { ...this.settings };
  }
  async saveSettings(patch: Partial<AppSettings>) {
    this.settings = { ...this.settings, ...patch };
    return { ...this.settings };
  }
  async getKv(key: string) {
    return this.kv.get(key) ?? null;
  }
  async setKv(key: string, value: string) {
    this.kv.set(key, value);
  }
}

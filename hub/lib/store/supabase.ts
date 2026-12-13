// Supabase の保管場所（本番）。サーバー側からだけ使う（service role キー）。
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, env, type AppSettings } from '../config';
import type { AiUsage, AuditEntry, Digest, InboxItem, Profile, PushSub, QueueItem, QueueOp, Task, TaskState } from '../types';
import type { Store } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

const toProfile = (r: Row): Profile => ({
  id: r.id,
  authUserId: r.auth_user_id,
  name: r.name,
  email: r.email,
  role: r.role,
  clinic: r.clinic,
  notionUserId: r.notion_user_id,
  slackUserId: r.slack_user_id,
  loginEnabled: r.login_enabled,
  createdAt: r.created_at,
});
const fromProfile = (p: Partial<Profile>): Row => ({
  ...(p.id ? { id: p.id } : {}),
  auth_user_id: p.authUserId ?? null,
  name: p.name,
  email: p.email || null,
  role: p.role,
  clinic: p.clinic,
  notion_user_id: p.notionUserId || null,
  slack_user_id: p.slackUserId || null,
  login_enabled: p.loginEnabled ?? true,
});

const toTask = (r: Row): Task => ({
  id: r.id,
  title: r.title,
  status: r.status,
  doDate: r.do_date,
  dueDate: r.due_date,
  doneDate: r.done_date,
  assignees: r.assignees ?? [],
  requesters: r.requesters ?? [],
  ballHolders: r.ball_holders ?? [],
  clinic: r.clinic,
  priority: r.priority,
  timeSlot: r.time_slot,
  rank: r.rank,
  nextStep: r.next_step,
  url: r.url,
  lastEdited: r.last_edited,
  trashed: r.trashed,
});
const fromTaskPatch = (t: Partial<Task>): Row => {
  const m: Record<string, string> = {
    id: 'id', title: 'title', status: 'status', doDate: 'do_date', dueDate: 'due_date', doneDate: 'done_date',
    assignees: 'assignees', requesters: 'requesters', ballHolders: 'ball_holders', clinic: 'clinic',
    priority: 'priority', timeSlot: 'time_slot', rank: 'rank', nextStep: 'next_step', url: 'url',
    lastEdited: 'last_edited', trashed: 'trashed',
  };
  const out: Row = {};
  for (const [k, v] of Object.entries(t)) if (m[k]) out[m[k]] = v;
  return out;
};

const toState = (r: Row): TaskState => ({
  taskId: r.task_id,
  postponeCount: r.postpone_count,
  lastActionDate: r.last_action_date,
  lastActionKind: r.last_action_kind,
  escalated1For: r.escalated1_for,
  escalated2For: r.escalated2_for,
  consultedAt: r.consulted_at,
});

const toQueue = (r: Row): QueueItem => ({
  id: r.id,
  taskId: r.task_id,
  op: r.op as QueueOp,
  status: r.status,
  attempts: r.attempts,
  lastError: r.last_error,
  createdBy: r.created_by,
  createdAt: r.created_at,
  doneAt: r.done_at,
});

const toInbox = (r: Row): InboxItem => ({
  id: r.id,
  profileId: r.profile_id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  taskId: r.task_id,
  readAt: r.read_at,
  createdAt: r.created_at,
});

export class SupabaseStore implements Store {
  db: SupabaseClient;
  constructor() {
    this.db = createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false } });
  }

  async listProfiles() {
    return (check(await this.db.from('profiles').select('*').order('name')) as Row[]).map(toProfile);
  }
  async getProfile(id: string) {
    const r = check(await this.db.from('profiles').select('*').eq('id', id).maybeSingle());
    return r ? toProfile(r) : null;
  }
  async getProfileByAuthId(authUserId: string) {
    const r = check(await this.db.from('profiles').select('*').eq('auth_user_id', authUserId).maybeSingle());
    return r ? toProfile(r) : null;
  }
  async getProfileByNotionId(notionUserId: string) {
    const r = check(await this.db.from('profiles').select('*').eq('notion_user_id', notionUserId).maybeSingle());
    return r ? toProfile(r) : null;
  }
  async upsertProfile(p: Omit<Profile, 'id'> & { id?: string }) {
    const r = check(await this.db.from('profiles').upsert(fromProfile(p)).select('*').single());
    return toProfile(r);
  }

  async listTasksForNotionUser(notionUserId: string) {
    const rows = check(
      await this.db.from('tasks').select('*').or(`assignees.cs.{${notionUserId}},requesters.cs.{${notionUserId}}`).eq('trashed', false),
    ) as Row[];
    return rows.map(toTask);
  }
  async listOpenTasks() {
    const rows = check(
      await this.db.from('tasks').select('*').eq('trashed', false).not('status', 'in', '("完了","やらない")'),
    ) as Row[];
    return rows.map(toTask);
  }
  async getTask(id: string) {
    const r = check(await this.db.from('tasks').select('*').eq('id', id).maybeSingle());
    return r ? toTask(r) : null;
  }
  async upsertTasks(tasks: Task[]) {
    if (!tasks.length) return;
    const now = new Date().toISOString();
    check(await this.db.from('tasks').upsert(tasks.map((t) => ({ ...fromTaskPatch(t), synced_at: now }))));
  }
  async patchTask(id: string, patch: Partial<Task>) {
    check(await this.db.from('tasks').update(fromTaskPatch(patch)).eq('id', id));
  }
  async deleteTask(id: string) {
    check(await this.db.from('tasks').delete().eq('id', id));
  }

  async getTaskStates(ids: string[]) {
    const m = new Map<string, TaskState>();
    if (!ids.length) return m;
    const rows = check(await this.db.from('task_states').select('*').in('task_id', ids)) as Row[];
    for (const r of rows) m.set(r.task_id, toState(r));
    return m;
  }
  async upsertTaskState(s: TaskState) {
    check(
      await this.db.from('task_states').upsert({
        task_id: s.taskId,
        postpone_count: s.postponeCount,
        last_action_date: s.lastActionDate,
        last_action_kind: s.lastActionKind,
        escalated1_for: s.escalated1For,
        escalated2_for: s.escalated2For,
        consulted_at: s.consultedAt,
      }),
    );
  }

  async enqueue(taskId: string, op: QueueOp, createdBy: string | null) {
    const r = check(
      await this.db.from('notion_queue').insert({ task_id: taskId, op, created_by: createdBy }).select('*').single(),
    );
    return toQueue(r);
  }
  async listPendingQueue(limit: number) {
    const rows = check(
      await this.db.from('notion_queue').select('*').eq('status', 'pending').order('created_at').limit(limit),
    ) as Row[];
    return rows.map(toQueue);
  }
  async listQueue(limit: number) {
    const rows = check(await this.db.from('notion_queue').select('*').order('created_at', { ascending: false }).limit(limit)) as Row[];
    return rows.map(toQueue);
  }
  async hasPendingFor(taskId: string) {
    const rows = check(
      await this.db.from('notion_queue').select('id').eq('status', 'pending').eq('task_id', taskId).limit(1),
    ) as Row[];
    return rows.length > 0;
  }
  async markQueue(id: string, patch: Partial<QueueItem>) {
    const row: Row = {};
    if (patch.status !== undefined) row.status = patch.status;
    if (patch.attempts !== undefined) row.attempts = patch.attempts;
    if (patch.lastError !== undefined) row.last_error = patch.lastError;
    if (patch.doneAt !== undefined) row.done_at = patch.doneAt;
    check(await this.db.from('notion_queue').update(row).eq('id', id));
  }
  async renameTaskId(tempId: string, realId: string) {
    check(await this.db.from('tasks').update({ id: realId }).eq('id', tempId));
    check(await this.db.from('task_states').update({ task_id: realId }).eq('task_id', tempId));
    check(await this.db.from('notion_queue').update({ task_id: realId }).eq('task_id', tempId));
    check(await this.db.from('inbox').update({ task_id: realId }).eq('task_id', tempId));
  }

  async addInbox(item: Omit<InboxItem, 'id' | 'createdAt' | 'readAt'>) {
    const r = check(
      await this.db
        .from('inbox')
        .insert({ profile_id: item.profileId, kind: item.kind, title: item.title, body: item.body, task_id: item.taskId })
        .select('*')
        .single(),
    );
    return toInbox(r);
  }
  async listInbox(profileId: string, limit: number) {
    const rows = check(
      await this.db.from('inbox').select('*').eq('profile_id', profileId).order('created_at', { ascending: false }).limit(limit),
    ) as Row[];
    return rows.map(toInbox);
  }
  async markInboxRead(profileId: string, id: string) {
    check(await this.db.from('inbox').update({ read_at: new Date().toISOString() }).eq('id', id).eq('profile_id', profileId));
  }

  async addAudit(e: Omit<AuditEntry, 'id' | 'at'>) {
    check(
      await this.db.from('audit_log').insert({
        actor_id: e.actorId,
        actor_name: e.actorName,
        action: e.action,
        target: e.target,
        detail: e.detail,
      }),
    );
  }
  async listAudit(limit: number) {
    const rows = check(await this.db.from('audit_log').select('*').order('at', { ascending: false }).limit(limit)) as Row[];
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      actorId: r.actor_id,
      actorName: r.actor_name,
      action: r.action,
      target: r.target,
      detail: r.detail,
    }));
  }

  async addAiUsage(u: Omit<AiUsage, 'id' | 'at'>) {
    check(
      await this.db.from('ai_usage').insert({
        profile_id: u.profileId,
        model: u.model,
        purpose: u.purpose,
        input_tokens: u.inputTokens,
        output_tokens: u.outputTokens,
        cache_read_tokens: u.cacheReadTokens,
        cache_write_tokens: u.cacheWriteTokens,
        cost_usd: u.costUsd,
      }),
    );
  }
  async listAiUsageSince(isoFrom: string) {
    const rows = check(await this.db.from('ai_usage').select('*').gte('at', isoFrom).order('at')) as Row[];
    return rows.map((r) => ({
      id: r.id,
      at: r.at,
      profileId: r.profile_id,
      model: r.model,
      purpose: r.purpose,
      inputTokens: r.input_tokens,
      outputTokens: r.output_tokens,
      cacheReadTokens: r.cache_read_tokens,
      cacheWriteTokens: r.cache_write_tokens,
      costUsd: Number(r.cost_usd),
    }));
  }

  async addPushSub(s: Omit<PushSub, 'id'>) {
    check(
      await this.db
        .from('push_subscriptions')
        .upsert({ profile_id: s.profileId, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth }, { onConflict: 'endpoint' }),
    );
  }
  async listPushSubs(profileId: string) {
    const rows = check(await this.db.from('push_subscriptions').select('*').eq('profile_id', profileId)) as Row[];
    return rows.map((r) => ({ id: r.id, profileId: r.profile_id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth }));
  }
  async removePushSub(endpoint: string) {
    check(await this.db.from('push_subscriptions').delete().eq('endpoint', endpoint));
  }

  async upsertDigests(d: Digest[]) {
    if (!d.length) return;
    check(
      await this.db.from('digests').upsert(
        d.map((x) => ({ id: x.id, channel_id: x.channelId, clinic: x.clinic, posted_at: x.postedAt, title: x.title, body: x.body })),
      ),
    );
  }
  async listDigestsSince(isoFrom: string) {
    const rows = check(
      await this.db.from('digests').select('*').gte('posted_at', isoFrom).order('posted_at', { ascending: false }),
    ) as Row[];
    return rows.map((r) => ({ id: r.id, channelId: r.channel_id, clinic: r.clinic, postedAt: r.posted_at, title: r.title, body: r.body }));
  }

  async getSettings(): Promise<AppSettings> {
    const raw = await this.getKv('settings');
    return { ...DEFAULT_SETTINGS, ...(raw ? JSON.parse(raw) : {}) };
  }
  async saveSettings(patch: Partial<AppSettings>) {
    const next = { ...(await this.getSettings()), ...patch };
    await this.setKv('settings', JSON.stringify(next));
    return next;
  }
  async getKv(key: string) {
    const r = check(await this.db.from('kv').select('value').eq('key', key).maybeSingle()) as Row | null;
    return r ? (r.value as string) : null;
  }
  async setKv(key: string, value: string) {
    check(await this.db.from('kv').upsert({ key, value, updated_at: new Date().toISOString() }));
  }
}

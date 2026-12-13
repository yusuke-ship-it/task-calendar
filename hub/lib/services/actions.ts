// 「今日」画面のボタンの中身。すべて操作ログを残し、Notion へは順番待ちで書く。
import { randomUUID } from 'node:crypto';
import { CLINIC_LABEL, CLOSED_STATUSES, STATUS } from '../config';
import { shortLabel, todayJst } from '../dates';
import { opToTaskPatch } from '../notion/map';
import { notify } from '../notify';
import { handoffCandidates, isMine, isOpen, postponeOptions, reportTargets } from '../rules';
import { runtime } from '../runtime';
import { postLog, who } from '../slack';
import type { Profile, QueueOp, Task, TaskState } from '../types';
import { processQueue } from './queue';

export class ActionError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

function emptyState(taskId: string): TaskState {
  return { taskId, postponeCount: 0, lastActionDate: null, lastActionKind: null, escalated1For: null, escalated2For: null, consultedAt: null };
}

async function loadMyTask(me: Profile, taskId: string): Promise<Task> {
  const { store } = runtime();
  const t = await store.getTask(taskId);
  if (!t || t.trashed) throw new ActionError('タスクが見つかりません', 404);
  if (!isMine(t, me.notionUserId)) throw new ActionError('このタスクの担当ではありません', 403);
  return t;
}

async function getState(taskId: string): Promise<TaskState> {
  const { store } = runtime();
  return (await store.getTaskStates([taskId])).get(taskId) ?? emptyState(taskId);
}

/** 書き込みを順番待ちに入れ、写しには先に反映する。すぐに1回書き込みも試す */
async function write(me: Profile, taskId: string, op: QueueOp) {
  const { store } = runtime();
  await store.enqueue(taskId, op, me.id);
  const patch = opToTaskPatch(op);
  if (Object.keys(patch).length) await store.patchTask(taskId, patch);
  // 画面を待たせないよう、結果は待たずに裏で進める（失敗しても毎分の定期処理がやり直す）
  void processQueue().catch((e) => console.error('[queue]', e));
}

async function audit(me: Profile, action: string, t: Pick<Task, 'id' | 'title'>, detail: Record<string, unknown> = {}) {
  const { store } = runtime();
  await store.addAudit({ actorId: me.id, actorName: me.name, action, target: t.id, detail: { title: t.title, ...detail } });
}

async function testMode() {
  return (await runtime().store.getSettings()).slackTestMode;
}

// ---------------------------------------------------------------- 完了

export async function completeTask(me: Profile, taskId: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  if (!isOpen(t)) return { ok: true, prevStatus: t.status, reported: [] as string[] };
  const prevStatus = t.status;
  const today = todayJst();
  await write(me, t.id, { kind: 'complete', doneDate: today });
  await audit(me, '完了', t, { prevStatus });

  // 依頼者が本人以外なら、依頼者へ報告（アプリ内＋Slackに記録）
  const reported: string[] = [];
  const tm = await testMode();
  for (const nid of reportTargets(t, me)) {
    const p = await store.getProfileByNotionId(nid);
    if (p?.loginEnabled) {
      await notify(p.id, 'report', { title: `${me.name}さんが「${t.title}」を完了しました`, url: '/' }, t.id);
    }
    await postLog(`✅ 完了報告：${who(me.name, me.slackUserId, true)}が「${t.title}」を完了しました → 依頼者 ${who(p?.name ?? '依頼者', p?.slackUserId ?? null, tm)}`);
    reported.push(p?.name ?? '依頼者');
  }
  return { ok: true, prevStatus, reported };
}

export async function undoComplete(me: Profile, taskId: string, prevStatus: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  if (t.status !== STATUS.done) return { ok: true };
  const status = prevStatus && !CLOSED_STATUSES.includes(prevStatus) ? prevStatus : STATUS.planned;
  await write(me, t.id, { kind: 'reopen', status });
  await audit(me, '完了を取り消し', t, { status });
  const tm = await testMode();
  for (const nid of reportTargets(t, me)) {
    const p = await store.getProfileByNotionId(nid);
    if (p?.loginEnabled) await notify(p.id, 'info', { title: `「${t.title}」の完了は取り消されました` }, t.id);
    await postLog(`↩️ 取り消し：${me.name}さんが「${t.title}」の完了を取り消しました（依頼者 ${who(p?.name ?? '依頼者', p?.slackUserId ?? null, tm)}）`);
  }
  return { ok: true };
}

// ---------------------------------------------------------------- A. 小さくして今日やる

export async function applyShrink(me: Profile, taskId: string, title: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  const clean = title.trim().slice(0, 200);
  if (!clean) throw new ActionError('やることを1行で書いてください');
  if (!me.notionUserId) throw new ActionError('Notion とのつながりが設定されていません');
  const today = todayJst();
  const tempId = `tmp-${randomUUID()}`;
  const requesters = t.requesters.length ? t.requesters : [me.notionUserId];
  const newTask: Task = {
    id: tempId, title: clean, status: STATUS.planned, doDate: today, dueDate: today, doneDate: null,
    assignees: [me.notionUserId], requesters, ballHolders: [me.notionUserId], clinic: t.clinic,
    priority: t.priority, timeSlot: null, rank: null, nextStep: null, url: null,
    lastEdited: new Date().toISOString(), trashed: false,
  };
  await store.upsertTasks([newTask]);
  await write(me, tempId, {
    kind: 'create', tempId, title: clean, assignee: me.notionUserId, requesters, date: today,
    clinic: t.clinic, prevTaskId: t.id, nextStep: null,
  });
  const s = await getState(t.id);
  await store.upsertTaskState({ ...s, lastActionDate: today, lastActionKind: 'shrink' });
  await audit(me, '小さくして今日やる', t, { newTitle: clean, newTaskId: tempId });
  await postLog(`🔹 小さく分けました：${me.name}さん「${t.title}」→ 今日「${clean}」`);
  return { ok: true, newTaskId: tempId };
}

/** A を取り消す：作ったタスクを消し、止まりの数え直しも元に戻す */
export async function undoShrink(me: Profile, taskId: string, newTaskId: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  // すでに Notion に登録済みなら、本物のIDに読み替える
  const id = (await store.getKv(`tmp:${newTaskId}`)) || newTaskId;
  const n = await store.getTask(id);
  if (n && isMine(n, me.notionUserId)) await write(me, id, { kind: 'trash' });
  const s = await getState(t.id);
  await store.upsertTaskState({ ...s, lastActionDate: null, lastActionKind: null });
  await audit(me, '小さくして今日やる を取り消し', t, { newTaskId });
  return { ok: true };
}

// ---------------------------------------------------------------- B. 誰かに頼む

export async function listHandoffCandidates(me: Profile, taskId: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  return handoffCandidates(t, me, await store.listProfiles()).map((p) => ({
    id: p.id,
    name: p.name,
    clinic: CLINIC_LABEL[p.clinic] ?? p.clinic,
  }));
}

export async function handoff(me: Profile, taskId: string, toProfileId: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  const target = (await store.listProfiles()).find((p) => p.id === toProfileId);
  if (!target || !handoffCandidates(t, me, [target]).length || !target.notionUserId) {
    throw new ActionError('この人には頼めません');
  }
  const today = todayJst();
  await write(me, t.id, { kind: 'reassign', notionUserId: target.notionUserId });
  const s = await getState(t.id);
  await store.upsertTaskState({ ...s, lastActionDate: today, lastActionKind: 'handoff' });
  await store.setKv(`handoff:${t.id}`, me.id);
  await audit(me, '誰かに頼む', t, { to: target.name });
  await notify(target.id, 'handoff', { title: `${me.name}さんから「${t.title}」を頼まれました`, url: '/' }, t.id);
  const tm = await testMode();
  await postLog(`🤝 依頼：${me.name}さん → ${who(target.name, target.slackUserId, tm)}「${t.title}」`);
  return { ok: true, to: target.name };
}

/** B を取り消す：頼んだ本人に戻す（頼んだ当日だけ） */
export async function undoHandoff(me: Profile, taskId: string) {
  const { store } = runtime();
  const t = await store.getTask(taskId);
  if (!t) throw new ActionError('タスクが見つかりません', 404);
  if ((await store.getKv(`handoff:${taskId}`)) !== me.id || !me.notionUserId) {
    throw new ActionError('元に戻せるのは頼んだ本人だけです', 403);
  }
  const prevAssignee = t.assignees[0] ? await store.getProfileByNotionId(t.assignees[0]) : null;
  await write(me, t.id, { kind: 'reassign', notionUserId: me.notionUserId });
  const s = await getState(t.id);
  await store.upsertTaskState({ ...s, lastActionDate: null, lastActionKind: null });
  await store.setKv(`handoff:${taskId}`, '');
  await audit(me, '誰かに頼む を取り消し', t);
  if (prevAssignee) await notify(prevAssignee.id, 'info', { title: `「${t.title}」の依頼は取り消されました` }, t.id);
  return { ok: true };
}

// ---------------------------------------------------------------- C. 期日を延ばす

export async function postpone(me: Profile, taskId: string, date: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  const today = todayJst();
  if (!postponeOptions(today).some((o) => o.date === date)) throw new ActionError('選べない日付です');
  const settings = await store.getSettings();
  const s = await getState(t.id);

  // 延期は2回まで。3回目は小林さんに相談が入る
  if (s.postponeCount >= settings.postponeLimit) {
    await store.upsertTaskState({ ...s, lastActionDate: today, lastActionKind: 'consult', consultedAt: new Date().toISOString() });
    const toId = settings.escalate1ProfileId;
    const to = toId ? await store.getProfile(toId) : null;
    if (to) {
      await notify(
        to.id,
        'consult',
        { title: `${me.name}さんから相談：「${t.title}」を${settings.postponeLimit + 1}回目の延期`, body: `元の期日 ${t.dueDate ? shortLabel(t.dueDate) : 'なし'}。一緒に次の一手を決めてください。`, url: '/' },
        t.id,
      );
    }
    await audit(me, '延期の相談（3回目）', t, { wanted: date });
    const tm = await testMode();
    await postLog(`🆘 延期の相談：${me.name}さん「${t.title}」（${settings.postponeLimit + 1}回目）→ ${who(to?.name ?? '小林', to?.slackUserId ?? null, tm)}`);
    return { ok: true, consulted: true, to: to?.name ?? '小林' };
  }

  const prevDue = t.dueDate;
  await write(me, t.id, { kind: 'reschedule', date });
  await store.upsertTaskState({ ...s, postponeCount: s.postponeCount + 1, lastActionDate: today, lastActionKind: 'postpone' });
  await audit(me, '期日を延ばす', t, { from: prevDue, to: date, count: s.postponeCount + 1 });
  await postLog(`📅 延期：${me.name}さん「${t.title}」${prevDue ? shortLabel(prevDue) : ''} → ${shortLabel(date)}（${s.postponeCount + 1}回目）`);
  return { ok: true, consulted: false, prevDue, left: settings.postponeLimit - s.postponeCount - 1 };
}

export async function undoPostpone(me: Profile, taskId: string, prevDue: string) {
  const { store } = runtime();
  const t = await loadMyTask(me, taskId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(prevDue)) throw new ActionError('元の日付が分かりません');
  await write(me, t.id, { kind: 'reschedule', date: prevDue });
  const s = await getState(t.id);
  await store.upsertTaskState({ ...s, postponeCount: Math.max(0, s.postponeCount - 1), lastActionDate: null, lastActionKind: null });
  await audit(me, '期日を延ばす を取り消し', t, { to: prevDue });
  return { ok: true };
}


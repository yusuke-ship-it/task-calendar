// Notion のページ ⇔ アプリのタスク の変換（純粋な関数）
import { PROP, STATUS } from '../config';
import { datePart } from '../dates';
import type { QueueOp, Task } from '../types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type NotionPage = Record<string, any>;

function text(prop: any): string {
  if (!prop) return '';
  const arr = prop.title ?? prop.rich_text ?? [];
  return arr.map((x: any) => x.plain_text ?? '').join('');
}
function people(prop: any): string[] {
  return (prop?.people ?? []).map((p: any) => p.id).filter(Boolean);
}
function select(prop: any): string | null {
  return prop?.select?.name ?? prop?.status?.name ?? null;
}
function date(prop: any): string | null {
  return datePart(prop?.date?.start ?? null);
}

export function pageToTask(page: NotionPage): Task {
  const p = page.properties ?? {};
  return {
    id: page.id,
    title: text(p[PROP.title]),
    status: select(p[PROP.status]) ?? '',
    doDate: date(p[PROP.doDate]),
    dueDate: date(p[PROP.dueDate]),
    doneDate: date(p[PROP.doneDate]),
    assignees: people(p[PROP.assignee]),
    requesters: people(p[PROP.requester]),
    ballHolders: people(p[PROP.ballHolder]),
    clinic: select(p[PROP.clinic]),
    priority: select(p[PROP.priority]),
    timeSlot: select(p[PROP.timeSlot]),
    rank: select(p[PROP.rank]),
    nextStep: text(p[PROP.nextStep]) || null,
    url: page.url ?? null,
    lastEdited: page.last_edited_time ?? new Date().toISOString(),
    trashed: !!(page.in_trash ?? page.archived),
  };
}

const rich = (s: string) => ({ rich_text: [{ type: 'text', text: { content: s.slice(0, 1900) } }] });

/** 書き込み内容 → Notion の properties */
export function opToProperties(op: QueueOp): Record<string, unknown> {
  switch (op.kind) {
    case 'complete':
      return {
        [PROP.status]: { select: { name: STATUS.done } },
        [PROP.doneDate]: { date: { start: op.doneDate } },
      };
    case 'reopen':
      return {
        [PROP.status]: { select: { name: op.status } },
        [PROP.doneDate]: { date: null },
      };
    case 'reschedule':
      return {
        [PROP.dueDate]: { date: { start: op.date } },
        [PROP.doDate]: { date: { start: op.date } },
      };
    case 'reassign':
      return {
        [PROP.assignee]: { people: [{ id: op.notionUserId }] },
        [PROP.ballHolder]: { people: [{ id: op.notionUserId }] },
      };
    case 'create': {
      const props: Record<string, unknown> = {
        [PROP.title]: { title: [{ type: 'text', text: { content: op.title.slice(0, 1900) } }] },
        [PROP.status]: { select: { name: STATUS.planned } },
        [PROP.assignee]: { people: [{ id: op.assignee }] },
        [PROP.ballHolder]: { people: [{ id: op.assignee }] },
        [PROP.doDate]: { date: { start: op.date } },
        [PROP.dueDate]: { date: { start: op.date } },
        [PROP.origin]: { select: { name: '自分' } },
      };
      if (op.requesters.length) props[PROP.requester] = { people: op.requesters.map((id) => ({ id })) };
      if (op.clinic) props[PROP.clinic] = { select: { name: op.clinic } };
      if (op.prevTaskId) props[PROP.prevTask] = { relation: [{ id: op.prevTaskId }] };
      if (op.nextStep) props[PROP.nextStep] = rich(op.nextStep);
      return props;
    }
    case 'trash':
      return {};
  }
}

/** 書き込みを、写し（Supabase）にも先に反映するための差分 */
export function opToTaskPatch(op: QueueOp): Partial<Task> {
  switch (op.kind) {
    case 'complete':
      return { status: STATUS.done, doneDate: op.doneDate };
    case 'reopen':
      return { status: op.status, doneDate: null };
    case 'reschedule':
      return { dueDate: op.date, doDate: op.date };
    case 'reassign':
      return { assignees: [op.notionUserId], ballHolders: [op.notionUserId] };
    case 'trash':
      return { trashed: true };
    case 'create':
      return {};
  }
}

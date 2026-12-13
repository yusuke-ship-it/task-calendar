// 「今日」画面の決まりごと（純粋な計算だけ。テストしやすいようにここに集める）
import { CLOSED_STATUSES } from './config';
import { addDays, diffDays, weekday } from './dates';
import type { Profile, Task, TaskState } from './types';

export function isOpen(t: Task): boolean {
  return !t.trashed && !CLOSED_STATUSES.includes(t.status);
}

/** 自分が担当か */
export function isMine(t: Task, notionUserId: string | null): boolean {
  return !!notionUserId && t.assignees.includes(notionUserId);
}

/**
 * 今日やることに出すか（質問1=A）
 * 実行日が今日以前、または期日が今日以前（期日超過＋今日締め切り）
 */
export function isForToday(t: Task, today: string): boolean {
  if (!isOpen(t)) return false;
  if (t.doDate && t.doDate <= today) return true;
  if (t.dueDate && t.dueDate <= today) return true;
  return false;
}

/** 止まっている＝期日を過ぎた（質問2=A） */
export function isOverdue(t: Task, today: string): boolean {
  return isOpen(t) && !!t.dueDate && t.dueDate < today;
}

/**
 * 「止まり」が始まった日。
 * 期日の翌日から数える。A/B/C を選んだ日があれば、その翌日から数え直す。
 */
export function stallStart(t: Task, state: TaskState | null): string | null {
  if (!t.dueDate) return null;
  let start = addDays(t.dueDate, 1);
  if (state?.lastActionDate) {
    const afterAction = addDays(state.lastActionDate, 1);
    if (afterAction > start) start = afterAction;
  }
  return start;
}

/** 止まって何日目か（0 = 止まっていない／今日すでに手を打った） */
export function stuckDays(t: Task, state: TaskState | null, today: string): number {
  if (!isOverdue(t, today)) return 0;
  const start = stallStart(t, state);
  if (!start || start > today) return 0;
  return diffDays(start, today) + 1;
}

/** 今日すでに A/B/C で手を打ったか */
export function actedToday(state: TaskState | null, today: string): boolean {
  return state?.lastActionDate === today;
}

export type EscalationLevel = 1 | 2;
/**
 * 知らせるべき段階。1=小林さん、2=伊藤さん。
 * 同じ「止まり」に対しては1回だけ知らせる。
 */
export function escalationsDue(
  t: Task,
  state: TaskState | null,
  today: string,
  days1: number,
  days2: number,
): EscalationLevel[] {
  const days = stuckDays(t, state, today);
  const start = stallStart(t, state);
  const due: EscalationLevel[] = [];
  if (!start) return due;
  if (days >= days1 && state?.escalated1For !== start) due.push(1);
  if (days >= days2 && state?.escalated2For !== start) due.push(2);
  return due;
}

/** 延期の選択肢：明日／金曜／来週月曜 */
export function postponeOptions(today: string): { label: string; date: string }[] {
  const wd = weekday(today);
  const tomorrow = addDays(today, 1);
  // 次の金曜（今日が金・土なら来週の金曜）
  let toFri = (5 - wd + 7) % 7;
  if (toFri <= 1) toFri += 7;
  const friday = addDays(today, toFri);
  let toMon = (1 - wd + 7) % 7;
  if (toMon === 0) toMon = 7;
  const monday = addDays(today, toMon);
  const opts = [
    { label: '明日', date: tomorrow },
    { label: '金曜', date: friday },
    { label: '来週月曜', date: monday },
  ];
  // 同じ日付が重ならないように
  const seen = new Set<string>();
  return opts.filter((o) => (seen.has(o.date) ? false : (seen.add(o.date), true)));
}

/** あと何回延期できるか */
export function postponesLeft(state: TaskState | null, limit: number): number {
  return Math.max(0, limit - (state?.postponeCount ?? 0));
}

const SLOT_ORDER = ['①⏰ 〜9:00', '②☀️ 9:00〜13:00', '③🕛 13:00〜18:00', '④🌙 18:00〜'];
const RANK_ORDER = ['🥇1位', '🥈2位', '🥉3位'];
const PRIORITY_ORDER = ['高', '中', '低'];
function idx(list: string[], v: string | null): number {
  const i = v ? list.indexOf(v) : -1;
  return i < 0 ? 99 : i;
}

export interface TodayView {
  stuck: { task: Task; days: number; acted: boolean; postponesLeft: number }[];
  today: Task[];
}

/** 「今日」画面に出す並び：止まっているものが一番上、そのあと今日やること */
export function buildToday(
  tasks: Task[],
  states: Map<string, TaskState>,
  me: Pick<Profile, 'notionUserId'>,
  today: string,
  postponeLimit: number,
): TodayView {
  const mine = tasks.filter((t) => isMine(t, me.notionUserId) && isForToday(t, today));
  const stuck = mine
    .filter((t) => isOverdue(t, today))
    .map((t) => {
      const s = states.get(t.id) ?? null;
      return {
        task: t,
        days: stuckDays(t, s, today),
        acted: actedToday(s, today),
        postponesLeft: postponesLeft(s, postponeLimit),
      };
    })
    .sort((a, b) => (a.task.dueDate ?? '').localeCompare(b.task.dueDate ?? ''));
  const rest = mine
    .filter((t) => !isOverdue(t, today))
    .sort(
      (a, b) =>
        idx(RANK_ORDER, a.rank) - idx(RANK_ORDER, b.rank) ||
        idx(SLOT_ORDER, a.timeSlot) - idx(SLOT_ORDER, b.timeSlot) ||
        idx(PRIORITY_ORDER, a.priority) - idx(PRIORITY_ORDER, b.priority) ||
        a.title.localeCompare(b.title),
    );
  return { stuck, today: rest };
}

/** 頼む相手の候補：同じ院の人（全社なら全員）。自分以外で Notion とつながっている人 */
export function handoffCandidates(task: Task, me: Profile, members: Profile[]): Profile[] {
  const clinic = task.clinic ?? me.clinic;
  return members
    .filter((p) => p.id !== me.id && p.notionUserId && p.loginEnabled)
    .filter((p) => clinic === '全社' || p.clinic === clinic || p.clinic === '全社')
    .sort((a, b) => (a.clinic === clinic ? 0 : 1) - (b.clinic === clinic ? 0 : 1));
}

/** 報告先：依頼者のうち、本人以外 */
export function reportTargets(task: Task, me: Pick<Profile, 'notionUserId'>): string[] {
  return task.requesters.filter((id) => id !== me.notionUserId);
}

/** 出勤日か（今は曜日で判定。シフト表から判定する仕組みは後で差し込む） */
export function isWorkday(date: string, workdays: number[]): boolean {
  return workdays.includes(weekday(date));
}

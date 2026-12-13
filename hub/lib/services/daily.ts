// 毎朝の処理：「今日やること」の通知と、止まっているタスクの自動の知らせ
import { todayJst } from '../dates';
import { notify } from '../notify';
import { buildToday, escalationsDue, isWorkday, stallStart, stuckDays } from '../rules';
import { runtime } from '../runtime';
import { postLog, who } from '../slack';
import type { Profile } from '../types';

export async function morningRun(now = new Date(), force = false) {
  const { store } = runtime();
  const today = todayJst(now);
  const settings = await store.getSettings();
  if (!force && !isWorkday(today, settings.workdays)) return { skipped: '出勤日ではない', sent: 0, escalated: 0 };
  if (!force && (await store.getKv('morningSent')) === today) return { skipped: '今日は送信済み', sent: 0, escalated: 0 };
  await store.setKv('morningSent', today);

  const sent = await sendMorning(today, settings.postponeLimit);
  const escalated = await runEscalations(today);
  return { skipped: null, sent, escalated };
}

async function sendMorning(today: string, postponeLimit: number): Promise<number> {
  const { store } = runtime();
  const members = (await store.listProfiles()).filter((p) => p.loginEnabled && p.notionUserId);
  let sent = 0;
  for (const me of members) {
    const tasks = await store.listTasksForNotionUser(me.notionUserId!);
    const states = await store.getTaskStates(tasks.map((t) => t.id));
    const view = buildToday(tasks, states, me, today, postponeLimit);
    const total = view.stuck.length + view.today.length;
    if (total === 0) continue;
    const title =
      view.stuck.length > 0
        ? `今日やること${total}件。止まっている${view.stuck.length}件を先に決めましょう`
        : `今日やること${total}件`;
    const body = [...view.stuck.map((s) => s.task.title), ...view.today.map((t) => t.title)].slice(0, 3).join('\n');
    await notify(me.id, 'morning', { title, body, url: '/' });
    sent++;
  }
  return sent;
}

/** 止まりが2日続いたら小林さんへ、3日で伊藤さんへ（同じ止まりには1回だけ） */
export async function runEscalations(today: string): Promise<number> {
  const { store } = runtime();
  const settings = await store.getSettings();
  const profiles = await store.listProfiles();
  const byNotion = new Map(profiles.filter((p) => p.notionUserId).map((p) => [p.notionUserId!, p]));
  const targets: Record<1 | 2, Profile | undefined> = {
    1: profiles.find((p) => p.id === settings.escalate1ProfileId),
    2: profiles.find((p) => p.id === settings.escalate2ProfileId),
  };
  const open = await store.listOpenTasks();
  const states = await store.getTaskStates(open.map((t) => t.id));
  let count = 0;
  for (const t of open) {
    const s = states.get(t.id) ?? null;
    const levels = escalationsDue(t, s, today, settings.escalateDays1, settings.escalateDays2);
    if (!levels.length) continue;
    const days = stuckDays(t, s, today);
    const start = stallStart(t, s)!;
    const assigneeNames = t.assignees.map((id) => byNotion.get(id)?.name ?? '担当者').join('・') || '担当者なし';
    const next = { taskId: t.id, postponeCount: 0, lastActionDate: null, lastActionKind: null, escalated1For: null, escalated2For: null, consultedAt: null, ...s };
    for (const lv of levels) {
      if (lv === 1) next.escalated1For = start;
      else next.escalated2For = start;
      const to = targets[lv];
      if (!to) continue;
      // 担当が知らせ先本人なら、本人の「今日」に出ているので送らない
      if (to.notionUserId && t.assignees.includes(to.notionUserId)) continue;
      await notify(to.id, 'escalation', {
        title: `「${t.title}」が${days}日止まっています（${assigneeNames}さん）`,
        body: `期日 ${t.dueDate}。声をかけて、次の一手を一緒に決めてください。`,
        url: '/',
      }, t.id);
      await postLog(`⚠️ 止まり${days}日：「${t.title}」（${assigneeNames}さん）→ ${who(to.name, to.slackUserId, settings.slackTestMode)}`);
      await store.addAudit({ actorId: null, actorName: '自動処理', action: `止まり${days}日の知らせ`, target: t.id, detail: { title: t.title, to: to.name } });
      count++;
    }
    await store.upsertTaskState(next);
  }
  return count;
}

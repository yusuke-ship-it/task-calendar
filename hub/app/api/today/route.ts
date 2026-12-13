import { canSeeDigest } from '@/lib/access';
import { currentProfile } from '@/lib/auth';
import { CLINIC_LABEL } from '@/lib/config';
import { shortLabel, todayJst } from '@/lib/dates';
import { handle } from '@/lib/http';
import { buildToday, postponeOptions } from '@/lib/rules';
import { runtime } from '@/lib/runtime';
import type { Task } from '@/lib/types';

export const dynamic = 'force-dynamic';

function view(t: Task) {
  return {
    id: t.id,
    title: t.title,
    status: t.status,
    dueDate: t.dueDate,
    dueLabel: t.dueDate ? shortLabel(t.dueDate) : null,
    clinic: t.clinic ? CLINIC_LABEL[t.clinic] ?? t.clinic : null,
    url: t.url,
    pending: t.id.startsWith('tmp-'),
  };
}

export async function GET(req: Request) {
  return handle(async () => {
    const me = await currentProfile(req);
    const { store } = runtime();
    const today = todayJst();
    const settings = await store.getSettings();
    const tasks = me.notionUserId ? await store.listTasksForNotionUser(me.notionUserId) : [];
    const states = await store.getTaskStates(tasks.map((t) => t.id));
    const v = buildToday(tasks, states, me, today, settings.postponeLimit);
    const doneToday = tasks.filter(
      (t) => !t.trashed && t.status === '完了' && t.doneDate === today && me.notionUserId && t.assignees.includes(me.notionUserId),
    );
    const inbox = await store.listInbox(me.id, 20);
    const since = new Date(Date.now() - 2 * 86400e3).toISOString();
    const digests = (await store.listDigestsSince(since)).filter((d) => canSeeDigest(me, d)).slice(0, 5);
    return {
      today,
      todayLabel: shortLabel(today),
      name: me.name,
      linked: !!me.notionUserId,
      stuck: v.stuck.map((s) => ({ ...view(s.task), days: s.days, acted: s.acted, postponesLeft: s.postponesLeft })),
      tasks: v.today.map(view),
      doneToday: doneToday.map(view),
      inbox: inbox.map((i) => ({ id: i.id, kind: i.kind, title: i.title, body: i.body, read: !!i.readAt, at: i.createdAt })),
      digests: digests.map((d) => ({ id: d.id, title: d.title, body: d.body, clinic: CLINIC_LABEL[d.clinic] ?? d.clinic, at: d.postedAt })),
      postponeOptions: postponeOptions(today).map((o) => ({ ...o, label: `${o.label} ${shortLabel(o.date)}` })),
    };
  });
}

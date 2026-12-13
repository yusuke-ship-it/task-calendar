// ボタンを押したときの流れを、メモリ上の保管場所と偽の Notion で確かめる（本物には書かない）
import { beforeEach, describe, expect, it, vi } from 'vitest';

process.env.DEMO_MODE = '1';

const { MemoryStore } = await import('@/lib/store/memory');
const { FakeNotion } = await import('@/lib/notion/fake');
const { setRuntime } = await import('@/lib/runtime');
const actions = await import('@/lib/services/actions');
const { processQueue } = await import('@/lib/services/queue');
const { syncFromNotion } = await import('@/lib/services/sync');
const { morningRun, runEscalations } = await import('@/lib/services/daily');
const { slackLog } = await import('@/lib/slack');
const { todayJst, addDays } = await import('@/lib/dates');
import type { Profile, Task } from '@/lib/types';

let store: InstanceType<typeof MemoryStore>;
let notion: InstanceType<typeof FakeNotion>;
const today = todayJst();

const me: Profile = { id: 'ueda', authUserId: null, name: '上田', email: null, role: 'director', clinic: '横須賀', notionUserId: 'n-ueda', slackUserId: 'U-UEDA', loginEnabled: true };
const boss: Profile = { id: 'ito', authUserId: null, name: '伊藤', email: null, role: 'owner', clinic: '全社', notionUserId: 'n-ito', slackUserId: 'U-ITO', loginEnabled: true };
const kob: Profile = { id: 'kob', authUserId: null, name: '小林', email: null, role: 'executive', clinic: '全社', notionUserId: 'n-kob', slackUserId: 'U-KOB', loginEnabled: true };
const staff: Profile = { id: 'uke', authUserId: null, name: '受付A', email: null, role: 'reception', clinic: '横須賀', notionUserId: 'n-uke', slackUserId: null, loginEnabled: true };

function t(p: Partial<Task> & { id: string }): Task {
  return {
    title: p.id, status: '予定', doDate: today, dueDate: null, doneDate: null, assignees: ['n-ueda'], requesters: [],
    ballHolders: [], clinic: '横須賀', priority: null, timeSlot: null, rank: null, nextStep: null, url: null,
    lastEdited: new Date().toISOString(), trashed: false, ...p,
  };
}

beforeEach(() => {
  store = new MemoryStore();
  notion = new FakeNotion();
  setRuntime({ store, notion });
  for (const p of [me, boss, kob, staff]) store.profiles.set(p.id, p);
  store.settings.escalate1ProfileId = kob.id;
  store.settings.escalate2ProfileId = boss.id;
  slackLog.length = 0;
  const tasks = [
    t({ id: 'req', requesters: ['n-ito'] }),
    t({ id: 'self', requesters: ['n-ueda'] }),
    t({ id: 'late', dueDate: addDays(today, -3), requesters: ['n-ito'] }),
  ];
  for (const x of tasks) {
    store.tasks.set(x.id, { ...x });
    notion.pages.set(x.id, { ...x });
  }
});

describe('完了ボタン', () => {
  it('Notion が完了になり、依頼者（本人以外）に報告が届き、Slack に記録が残る', async () => {
    const r = await actions.completeTask(me, 'req');
    await processQueue();
    expect(notion.pages.get('req')).toMatchObject({ status: '完了', doneDate: today });
    expect(r.reported).toEqual(['伊藤']);
    expect(store.inbox.find((i) => i.profileId === 'ito')?.title).toContain('完了しました');
    expect(slackLog.some((l) => l.includes('完了報告'))).toBe(true);
    expect(store.audit.some((a) => a.action === '完了')).toBe(true);
  });
  it('自分が依頼者なら報告しない', async () => {
    await actions.completeTask(me, 'self');
    expect(store.inbox).toHaveLength(0);
  });
  it('元に戻すと未完了に戻る', async () => {
    const r = await actions.completeTask(me, 'req');
    await actions.undoComplete(me, 'req', r.prevStatus);
    await processQueue();
    expect(notion.pages.get('req')).toMatchObject({ status: '予定', doneDate: null });
  });
  it('担当でないタスクは完了できない', async () => {
    await expect(actions.completeTask(staff, 'req')).rejects.toThrow('担当ではありません');
  });
  it('Notion が一時的に失敗しても、順番待ちに残ってやり直す', async () => {
    notion.failNext = 1;
    await actions.completeTask(me, 'req');
    expect(store.tasks.get('req')?.status).toBe('完了'); // 画面ではすぐ完了に見える
    await processQueue(); // 1回目（ボタンを押した直後）は失敗、2回目で成功
    expect(store.queue[0]).toMatchObject({ status: 'done', attempts: 2 });
    expect(notion.pages.get('req')?.status).toBe('完了');
  });
  it('5回失敗したら止めて、操作ログに残す', async () => {
    notion.failNext = 99;
    await actions.completeTask(me, 'req');
    for (let i = 0; i < 5; i++) await processQueue();
    expect(store.queue[0].status).toBe('failed');
    expect(store.audit.some((a) => a.action === 'Notion書き込み失敗')).toBe(true);
  });
  it('書き込み待ちの間は、Notion から取り込んでも写しを上書きしない', async () => {
    notion.failNext = 5;
    await actions.completeTask(me, 'req');
    await syncFromNotion();
    expect(store.tasks.get('req')?.status).toBe('完了');
  });
});

describe('A. 小さくして今日やる', () => {
  it('新しいタスクが今日の日付で Notion に作られ、元のタスクとつながる', async () => {
    const r = await actions.applyShrink(me, 'late', '価格表の見出しだけ作る');
    await processQueue();
    const created = notion.writes.find((w) => w.kind === 'create');
    expect(created).toBeTruthy();
    const page = notion.pages.get(created!.pageId)!;
    expect(page).toMatchObject({ title: '価格表の見出しだけ作る', doDate: today, dueDate: today, assignees: ['n-ueda'] });
    expect(created!.properties!['前のタスク']).toEqual({ relation: [{ id: 'late' }] });
    expect(store.tasks.has(r.newTaskId)).toBe(false); // 仮IDは本物のIDに付け替わる
    expect(store.tasks.get(created!.pageId)).toBeTruthy();
    expect(store.states.get('late')?.lastActionDate).toBe(today);
  });
  it('元に戻すと作ったタスクを消す（Notion 登録前でも）', async () => {
    const r = await actions.applyShrink(me, 'late', '見出しだけ');
    await actions.undoShrink(me, 'late', r.newTaskId);
    await processQueue();
    const created = notion.writes.find((w) => w.kind === 'create')!;
    expect(notion.pages.get(created.pageId)?.trashed).toBe(true);
    expect(store.states.get('late')?.lastActionDate).toBeNull();
  });
});

describe('B. 誰かに頼む', () => {
  it('担当が替わり、相手にお知らせが届く。元に戻せる', async () => {
    const cands = await actions.listHandoffCandidates(me, 'late');
    expect(cands.map((c) => c.id)).toContain('uke');
    await actions.handoff(me, 'late', 'uke');
    await processQueue();
    expect(notion.pages.get('late')?.assignees).toEqual(['n-uke']);
    expect(store.inbox.find((i) => i.profileId === 'uke')?.kind).toBe('handoff');
    await actions.undoHandoff(me, 'late');
    await processQueue();
    expect(notion.pages.get('late')?.assignees).toEqual(['n-ueda']);
  });
});

describe('C. 期日を延ばす', () => {
  it('2回まで延ばせて、3回目は小林さんへの相談になる', async () => {
    const opts = (await import('@/lib/rules')).postponeOptions(today);
    const r1 = await actions.postpone(me, 'late', opts[0].date);
    expect(r1.consulted).toBe(false);
    await actions.postpone(me, 'late', opts[1].date);
    const r3 = await actions.postpone(me, 'late', opts[0].date);
    expect(r3.consulted).toBe(true);
    expect(store.inbox.find((i) => i.profileId === 'kob')?.kind).toBe('consult');
    await processQueue();
    expect(notion.pages.get('late')?.dueDate).toBe(opts[1].date);
  });
  it('選択肢にない日付は受け付けない', async () => {
    await expect(actions.postpone(me, 'late', '2030-01-01')).rejects.toThrow('選べない日付');
  });
});

describe('毎朝の処理', () => {
  it('止まり3日のタスクは小林さんと伊藤さんに1回ずつ知らせる', async () => {
    expect(await runEscalations(today)).toBe(2);
    expect(store.inbox.filter((i) => i.kind === 'escalation').map((i) => i.profileId).sort()).toEqual(['ito', 'kob']);
    expect(await runEscalations(today)).toBe(0); // 2回目は送らない
  });
  it('出勤日でなければ送らない／同じ日に2回送らない', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T00:00:00+09:00')); // 日曜
    expect((await morningRun(new Date())).skipped).toBe('出勤日ではない');
    vi.setSystemTime(new Date('2026-12-14T07:00:00+09:00')); // 月曜
    const first = await morningRun(new Date());
    expect(first.skipped).toBeNull();
    expect(first.sent).toBeGreaterThan(0);
    expect((await morningRun(new Date())).skipped).toBe('今日は送信済み');
    vi.useRealTimers();
  });
});

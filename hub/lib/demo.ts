// お試しモードのダミーデータ（本物のデータは使わない）
import { addDays, todayJst } from './dates';
import type { FakeNotion } from './notion/fake';
import type { MemoryStore } from './store/memory';
import type { Task } from './types';

export const DEMO_USERS = {
  ito: { id: 'demo-ito', notion: 'n-ito', slack: 'U0C50CCFHHS' },
  kobayashi: { id: 'demo-kobayashi', notion: 'n-kobayashi', slack: 'U0C4WQ26BA6' },
  ueda: { id: 'demo-ueda', notion: 'n-ueda', slack: 'U0C4RRNHNR1' },
  uketsuke: { id: 'demo-uketsuke', notion: 'n-uketsuke', slack: null },
};

function task(p: Partial<Task> & { id: string; title: string }): Task {
  return {
    status: '予定', doDate: null, dueDate: null, doneDate: null, assignees: [], requesters: [], ballHolders: [],
    clinic: '横須賀', priority: null, timeSlot: null, rank: null, nextStep: null, url: null,
    lastEdited: new Date().toISOString(), trashed: false, ...p,
  };
}

export function seedDemo(store: MemoryStore, notion: FakeNotion) {
  const U = DEMO_USERS;
  const now = new Date().toISOString();
  const profiles = [
    { id: U.ito.id, name: '伊藤', role: 'owner', clinic: '全社', notionUserId: U.ito.notion, slackUserId: U.ito.slack },
    { id: U.kobayashi.id, name: '小林', role: 'executive', clinic: '全社', notionUserId: U.kobayashi.notion, slackUserId: U.kobayashi.slack },
    { id: U.ueda.id, name: '上田', role: 'director', clinic: '横須賀', notionUserId: U.ueda.notion, slackUserId: U.ueda.slack },
    { id: U.uketsuke.id, name: '受付A', role: 'reception', clinic: '横須賀', notionUserId: U.uketsuke.notion, slackUserId: null },
  ] as const;
  for (const p of profiles) {
    store.profiles.set(p.id, { ...p, authUserId: null, email: null, loginEnabled: true, createdAt: now });
  }
  notion.users = profiles.map((p) => ({ id: p.notionUserId, name: p.name, email: null }));
  store.settings.escalate1ProfileId = U.kobayashi.id;
  store.settings.escalate2ProfileId = U.ito.id;

  const t = todayJst();
  const tasks: Task[] = [
    task({ id: 'demo-t1', title: 'インスタ広告の価格表を1枚作る', status: '進行中', doDate: addDays(t, -3), dueDate: addDays(t, -2), assignees: [U.ueda.notion], requesters: [U.ito.notion], priority: '高' }),
    task({ id: 'demo-t2', title: '再診の電話を10件かける', doDate: t, dueDate: t, assignees: [U.ueda.notion], requesters: [U.kobayashi.notion], timeSlot: '③🕛 13:00〜18:00' }),
    task({ id: 'demo-t3', title: '鈴木先生の売上の考えをSlackに3行で書く', doDate: t, assignees: [U.ueda.notion], requesters: [U.ueda.notion], timeSlot: '②☀️ 9:00〜13:00' }),
    task({ id: 'demo-t4', title: '来週のシフト表を確認する', doDate: addDays(t, 2), dueDate: addDays(t, 3), assignees: [U.ueda.notion] }),
    task({ id: 'demo-t5', title: '受付の電話メモを3件まとめる', doDate: t, dueDate: addDays(t, -1), assignees: [U.uketsuke.notion], requesters: [U.ueda.notion] }),
    task({ id: 'demo-t6', title: '白山の新患数を先週と比べる', doDate: t, assignees: [U.ito.notion], requesters: [U.ito.notion], clinic: '全社' }),
    task({ id: 'demo-t7', title: '金沢文庫のチラシ案を1つ選ぶ', doDate: addDays(t, -1), dueDate: addDays(t, -1), assignees: [U.ito.notion], requesters: [U.kobayashi.notion], clinic: 'アクティブレスト' }),
  ];
  for (const x of tasks) {
    store.tasks.set(x.id, x);
    notion.pages.set(x.id, x);
  }

  store.digests.set('demo-d1', {
    id: 'demo-d1', channelId: 'C0C4WLT1BTL', clinic: '横須賀', postedAt: new Date(Date.now() - 3600e3).toISOString(),
    title: '変化の感知：横須賀 初診数が先週より3人少ない',
    body: '初診 12→9（-3）\n再診率 68%→71%\n・土曜の予約枠が埋まっていない\n・インスタ経由が0件',
  });
  store.digests.set('demo-d2', {
    id: 'demo-d2', channelId: 'C0C4YNVGJL9', clinic: '全社', postedAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
    title: 'プランの追跡：3院で止まっているプラン 2件',
    body: '横須賀：インスタ価格表（期日超過2日）\n白山：再診電話（未登録）',
  });
}

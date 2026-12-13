// Notion → 写し（Supabase）。変わった分だけ数分ごとに取ってくる
import { runtime } from '../runtime';

export async function syncFromNotion(): Promise<{ fetched: number; saved: number; full: boolean }> {
  const { store, notion } = runtime();
  const last = await store.getKv('notionSyncedAt');
  const startedAt = new Date();
  // 取りこぼしがないよう、前回より2分前から取る
  const since = last ? new Date(Date.parse(last) - 2 * 60 * 1000).toISOString() : null;
  const tasks = await notion.fetchTasks(since);

  // アプリから書き込み待ちのタスクは、書き終わるまで写しを上書きしない
  const toSave = [];
  for (const t of tasks) {
    if (await store.hasPendingFor(t.id)) continue;
    toSave.push(t);
  }
  await store.upsertTasks(toSave);
  await store.setKv('notionSyncedAt', startedAt.toISOString());
  return { fetched: tasks.length, saved: toSave.length, full: !since };
}

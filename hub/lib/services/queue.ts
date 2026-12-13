// Notion への書き込みを順番に1件ずつ行う（同時に多く叩かないため）
import { opToProperties } from '../notion/map';
import { runtime } from '../runtime';
import type { QueueItem } from '../types';

const MAX_ATTEMPTS = 5;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let tail: Promise<number> = Promise.resolve(0);

/** 待っている書き込みを処理する。同じサーバー内では1本の列に並べて、同時に走らせない */
export function processQueue(limit = 20): Promise<number> {
  tail = tail.catch(() => 0).then(() => run(limit));
  return tail;
}

async function run(limit: number): Promise<number> {
  const { store } = runtime();
  const tried = new Set<string>();
  let done = 0;
  // 処理中に新しく入った書き込みも続けて処理する（同じものは1回の実行で1度だけ試す）
  while (tried.size < limit) {
    const items = (await store.listPendingQueue(limit)).filter((q) => !tried.has(q.id));
    if (!items.length) break;
    for (const item of items) {
      tried.add(item.id);
      if (await processOne(item)) done++;
      await sleep(350); // Notion の目安：1秒に3回まで
    }
  }
  return done;
}

async function processOne(item: QueueItem): Promise<boolean> {
  const { store, notion } = runtime();
  try {
    if (item.op.kind === 'create') {
      const created = await notion.createPage(opToProperties(item.op));
      await store.markQueue(item.id, { status: 'done', doneAt: new Date().toISOString(), attempts: item.attempts + 1 });
      await store.setKv(`tmp:${item.op.tempId}`, created.id);
      await store.renameTaskId(item.op.tempId, created.id);
      await store.upsertTasks([created]);
    } else if (item.op.kind === 'trash') {
      if (!item.taskId.startsWith('tmp-')) await notion.trashPage(item.taskId);
      await store.markQueue(item.id, { status: 'done', doneAt: new Date().toISOString(), attempts: item.attempts + 1 });
    } else {
      const updated = await notion.updatePage(item.taskId, opToProperties(item.op));
      await store.markQueue(item.id, { status: 'done', doneAt: new Date().toISOString(), attempts: item.attempts + 1 });
      if (!(await store.hasPendingFor(item.taskId))) await store.upsertTasks([updated]);
    }
    return true;
  } catch (e) {
    const attempts = item.attempts + 1;
    const msg = e instanceof Error ? e.message : String(e);
    await store.markQueue(item.id, { attempts, lastError: msg, status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending' });
    if (attempts >= MAX_ATTEMPTS) {
      await store.addAudit({ actorId: null, actorName: '自動処理', action: 'Notion書き込み失敗', target: item.taskId, detail: { op: item.op, error: msg } });
    }
    return false;
  }
}

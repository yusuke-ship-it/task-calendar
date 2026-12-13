// 定期処理の一覧（Vercel Cron と管理画面の「今すぐ実行」から呼ぶ）
import { morningRun } from './services/daily';
import { syncDigests } from './services/digests';
import { processQueue } from './services/queue';
import { syncFromNotion } from './services/sync';

export const JOBS: Record<string, (force: boolean) => Promise<unknown>> = {
  sync: () => syncFromNotion(),
  queue: () => processQueue(40),
  digests: () => syncDigests(),
  morning: (force) => morningRun(new Date(), force),
};

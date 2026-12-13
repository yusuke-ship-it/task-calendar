// 通知の入口。今は Web Push。後で LINE などに差し替えられるよう、ここだけを通す。
import { runtime } from '../runtime';
import type { InboxKind } from '../types';
import { WebPushChannel } from './webpush';

export interface NotifyMessage {
  title: string; // 1行で結論から
  body?: string;
  url?: string; // タップしたときに開く画面
}

export interface NotifyChannel {
  name: string;
  send(profileId: string, msg: NotifyMessage): Promise<number>; // 届けた端末の数
}

// 将来 LINE に替えるときは、NotifyChannel を作ってここに足すだけ
const channels: NotifyChannel[] = [new WebPushChannel()];

/**
 * アプリ内のお知らせに残し、スマホにも通知する。
 * 通知が届かなくても、お知らせは「今日」画面に残る。
 */
export async function notify(
  profileId: string,
  kind: InboxKind,
  msg: NotifyMessage,
  taskId: string | null = null,
): Promise<void> {
  const { store } = runtime();
  await store.addInbox({ profileId, kind, title: msg.title, body: msg.body ?? null, taskId });
  for (const ch of channels) {
    try {
      await ch.send(profileId, msg);
    } catch (e) {
      console.error(`[notify:${ch.name}]`, e);
    }
  }
}

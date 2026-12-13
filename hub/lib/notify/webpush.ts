import * as webpush from 'web-push';
import { env } from '../config';
import { runtime } from '../runtime';
import type { NotifyChannel, NotifyMessage } from './index';

let configured = false;
function ready(): boolean {
  if (!env.vapidPublicKey || !env.vapidPrivateKey) return false;
  if (!configured) {
    webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey);
    configured = true;
  }
  return true;
}

export class WebPushChannel implements NotifyChannel {
  name = 'webpush';
  async send(profileId: string, msg: NotifyMessage): Promise<number> {
    if (!ready()) return 0;
    const { store } = runtime();
    const subs = await store.listPushSubs(profileId);
    let sent = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ title: msg.title, body: msg.body ?? '', url: msg.url ?? '/' }),
          { TTL: 60 * 60 * 12 },
        );
        sent++;
      } catch (e: unknown) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await store.removePushSub(s.endpoint); // もう使われていない端末
        else console.error('[webpush]', e);
      }
    }
    return sent;
  }
}

import { currentProfile, HttpError } from '@/lib/auth';
import { body, handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handle(async () => {
    const me = await currentProfile(req);
    const b = await body<{ endpoint?: string; keys?: { p256dh?: string; auth?: string } }>(req);
    if (!b.endpoint || !b.keys?.p256dh || !b.keys?.auth) throw new HttpError(400, '通知の登録に失敗しました');
    await runtime().store.addPushSub({ profileId: me.id, endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth });
    return { ok: true };
  });
}

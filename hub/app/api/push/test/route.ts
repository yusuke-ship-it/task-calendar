import { currentProfile } from '@/lib/auth';
import { handle } from '@/lib/http';
import { notify } from '@/lib/notify';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handle(async () => {
    const me = await currentProfile(req);
    await notify(me.id, 'info', { title: '通知のテストです。届いていればOK', url: '/' });
    return { ok: true };
  });
}

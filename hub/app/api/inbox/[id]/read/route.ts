import { currentProfile } from '@/lib/auth';
import { handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';

export const dynamic = 'force-dynamic';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const me = await currentProfile(req);
    await runtime().store.markInboxRead(me.id, id);
    return { ok: true };
  });
}

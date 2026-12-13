import { HttpError, requireAdmin } from '@/lib/auth';
import { body, handle } from '@/lib/http';
import { JOBS } from '@/lib/jobs';
import { runtime } from '@/lib/runtime';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireAdmin(req);
    const { job } = await body<{ job: string }>(req);
    const fn = JOBS[job];
    if (!fn) throw new HttpError(400, 'ありません');
    const result = await fn(true);
    await runtime().store.addAudit({ actorId: admin.id, actorName: admin.name, action: `手動実行: ${job}`, target: null, detail: { result } });
    return { ok: true, result };
  });
}

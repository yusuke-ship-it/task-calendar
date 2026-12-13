import { NextResponse } from 'next/server';
import { isCron } from '@/lib/auth';
import { JOBS } from '@/lib/jobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(req: Request, ctx: { params: Promise<{ job: string }> }) {
  const { job } = await ctx.params;
  if (!isCron(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const fn = JOBS[job];
  if (!fn) return NextResponse.json({ error: 'not found' }, { status: 404 });
  try {
    return NextResponse.json({ ok: true, result: await fn(false) });
  } catch (e) {
    console.error(`[cron:${job}]`, e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

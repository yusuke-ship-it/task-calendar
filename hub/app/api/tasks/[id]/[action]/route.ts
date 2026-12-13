import { proposeShrink } from '@/lib/ai';
import { currentProfile, HttpError } from '@/lib/auth';
import { body, handle } from '@/lib/http';
import { isMine } from '@/lib/rules';
import { runtime } from '@/lib/runtime';
import {
  applyShrink,
  completeTask,
  handoff,
  listHandoffCandidates,
  postpone,
  undoComplete,
  undoHandoff,
  undoPostpone,
  undoShrink,
} from '@/lib/services/actions';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string; action: string }> };

export async function GET(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { id, action } = await ctx.params;
    const me = await currentProfile(req);
    if (action === 'candidates') return listHandoffCandidates(me, id);
    throw new HttpError(404, 'ありません');
  });
}

export async function POST(req: Request, ctx: Ctx) {
  return handle(async () => {
    const { id, action } = await ctx.params;
    const me = await currentProfile(req);
    const b = await body<Record<string, string>>(req).catch(() => ({}) as Record<string, string>);
    switch (action) {
      case 'complete':
        return completeTask(me, id);
      case 'undo-complete':
        return undoComplete(me, id, b.prevStatus ?? '');
      case 'shrink-propose': {
        const t = await runtime().store.getTask(id);
        if (!t || !isMine(t, me.notionUserId)) throw new HttpError(404, 'タスクが見つかりません');
        return proposeShrink(me.id, t);
      }
      case 'shrink-apply':
        return applyShrink(me, id, b.title ?? '');
      case 'shrink-undo':
        return undoShrink(me, id, b.newTaskId ?? '');
      case 'handoff':
        return handoff(me, id, b.toProfileId ?? '');
      case 'handoff-undo':
        return undoHandoff(me, id);
      case 'postpone':
        return postpone(me, id, b.date ?? '');
      case 'postpone-undo':
        return undoPostpone(me, id, b.prevDue ?? '');
      default:
        throw new HttpError(404, 'ありません');
    }
  });
}

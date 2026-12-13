import { monthSpend } from '@/lib/ai';
import { requireAdmin } from '@/lib/auth';
import { CLINIC_LABEL, isProductionNotion } from '@/lib/config';
import { handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';
import { ROLE_LABEL } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(async () => {
    await requireAdmin(req);
    const { store } = runtime();
    const [audit, spend, settings, queue, members, syncedAt] = await Promise.all([
      store.listAudit(100),
      monthSpend(),
      store.getSettings(),
      store.listQueue(30),
      store.listProfiles(),
      store.getKv('notionSyncedAt'),
    ]);
    return {
      audit,
      spend: { ...spend, budget: settings.monthlyBudgetUsd, ratio: spend.total / settings.monthlyBudgetUsd },
      settings,
      queue: queue.map((q) => ({ id: q.id, kind: q.op.kind, taskId: q.taskId, status: q.status, attempts: q.attempts, error: q.lastError, at: q.createdAt })),
      members: members.map((m) => ({ ...m, roleLabel: ROLE_LABEL[m.role], clinicLabel: CLINIC_LABEL[m.clinic] ?? m.clinic })),
      syncedAt,
      production: isProductionNotion(),
    };
  });
}

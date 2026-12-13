import { HttpError, requireAdmin } from '@/lib/auth';
import type { AppSettings } from '@/lib/config';
import { body, handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireAdmin(req);
    const b = await body<Partial<AppSettings>>(req);
    const patch: Partial<AppSettings> = {};
    if (b.monthlyBudgetUsd !== undefined) {
      const v = Number(b.monthlyBudgetUsd);
      if (!(v > 0 && v < 10000)) throw new HttpError(400, '上限の金額を確認してください');
      patch.monthlyBudgetUsd = v;
    }
    if (b.workdays !== undefined) {
      if (!Array.isArray(b.workdays) || b.workdays.some((d) => ![0, 1, 2, 3, 4, 5, 6].includes(d))) throw new HttpError(400, '曜日を確認してください');
      patch.workdays = [...new Set(b.workdays)].sort();
    }
    if (b.slackTestMode !== undefined) patch.slackTestMode = !!b.slackTestMode;
    if (b.escalate1ProfileId !== undefined) patch.escalate1ProfileId = b.escalate1ProfileId || undefined;
    if (b.escalate2ProfileId !== undefined) patch.escalate2ProfileId = b.escalate2ProfileId || undefined;
    const { store } = runtime();
    const saved = await store.saveSettings(patch);
    await store.addAudit({ actorId: admin.id, actorName: admin.name, action: '設定を変更', target: null, detail: patch as Record<string, unknown> });
    return saved;
  });
}

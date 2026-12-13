// ログインの前に呼ぶ。最初の1回だけ、伊藤さん（OWNER_EMAIL）を管理者として登録する
import { ensureAuthUser } from '@/lib/auth';
import { env, isDemoMode } from '@/lib/config';
import { body, handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  return handle(async () => {
    if (isDemoMode() || !env.ownerEmail) return { ok: true };
    const { email } = await body<{ email?: string }>(req);
    if ((email ?? '').trim().toLowerCase() !== env.ownerEmail) return { ok: true };
    const { store } = runtime();
    const profiles = await store.listProfiles();
    if (profiles.some((p) => p.role === 'owner')) return { ok: true };
    const authUserId = await ensureAuthUser(env.ownerEmail);
    const p = await store.upsertProfile({
      authUserId, name: '伊藤', email: env.ownerEmail, role: 'owner', clinic: '全社',
      notionUserId: null, slackUserId: 'U0C50CCFHHS', loginEnabled: true,
    });
    await store.addAudit({ actorId: p.id, actorName: p.name, action: '最初の管理者を登録', target: p.id, detail: null });
    return { ok: true };
  });
}

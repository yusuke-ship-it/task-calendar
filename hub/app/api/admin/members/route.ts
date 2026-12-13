import { ensureAuthUser, HttpError, requireAdmin } from '@/lib/auth';
import { CLINICS, type Clinic } from '@/lib/config';
import { body, handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';
import type { Role } from '@/lib/types';

export const dynamic = 'force-dynamic';
const ROLES: Role[] = ['reception', 'therapist', 'director', 'executive', 'owner'];

interface MemberInput {
  id?: string;
  name: string;
  email?: string;
  role: Role;
  clinic: Clinic;
  notionUserId?: string;
  slackUserId?: string;
  loginEnabled?: boolean;
}

export async function POST(req: Request) {
  return handle(async () => {
    const admin = await requireAdmin(req);
    const b = await body<MemberInput>(req);
    if (!b.name?.trim()) throw new HttpError(400, '名前を入れてください');
    if (!ROLES.includes(b.role)) throw new HttpError(400, '役割を選んでください');
    if (!CLINICS.includes(b.clinic)) throw new HttpError(400, '院を選んでください');
    const { store } = runtime();
    const existing = b.id ? await store.getProfile(b.id) : null;
    const email = b.email?.trim().toLowerCase() || null;
    const loginEnabled = b.loginEnabled ?? true;
    if (loginEnabled && !email) throw new HttpError(400, 'ログインする人はメールアドレスが必要です');
    let authUserId = existing?.authUserId ?? null;
    if (loginEnabled && email && (!authUserId || existing?.email !== email)) authUserId = await ensureAuthUser(email);
    const saved = await store.upsertProfile({
      id: existing?.id,
      authUserId,
      name: b.name.trim(),
      email,
      role: b.role,
      clinic: b.clinic,
      notionUserId: b.notionUserId || null,
      slackUserId: b.slackUserId?.trim() || null,
      loginEnabled,
    });
    await store.addAudit({
      actorId: admin.id,
      actorName: admin.name,
      action: existing ? '利用者を変更' : '利用者を追加',
      target: saved.id,
      detail: { name: saved.name, role: saved.role, clinic: saved.clinic, loginEnabled },
    });
    return saved;
  });
}

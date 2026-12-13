// ログインしている人を調べる（サーバー側）
import { createClient } from '@supabase/supabase-js';
import { env, isDemoMode } from './config';
import { isAdmin } from './access';
import { runtime } from './runtime';
import type { Profile } from './types';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function currentProfile(req: Request): Promise<Profile> {
  const { store } = runtime();
  if (isDemoMode()) {
    const id = req.headers.get('x-demo-user');
    const p = id ? await store.getProfile(id) : null;
    if (!p) throw new HttpError(401, 'ログインしてください');
    return p;
  }
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) throw new HttpError(401, 'ログインしてください');
  const sb = createClient(env.supabaseUrl, env.supabaseAnonKey, { auth: { persistSession: false } });
  const { data, error } = await sb.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'ログインし直してください');
  const p = await store.getProfileByAuthId(data.user.id);
  if (!p || !p.loginEnabled) throw new HttpError(403, 'このアプリの利用者として登録されていません');
  return p;
}

export async function requireAdmin(req: Request): Promise<Profile> {
  const p = await currentProfile(req);
  if (!isAdmin(p)) throw new HttpError(403, '伊藤さんだけが使える画面です');
  return p;
}

/** 定期実行（Vercel Cron）からの呼び出しか */
export function isCron(req: Request): boolean {
  if (isDemoMode() && !env.cronSecret) return true;
  return !!env.cronSecret && req.headers.get('authorization') === `Bearer ${env.cronSecret}`;
}

/** 管理者が利用者を追加したとき、ログイン用のアカウントも作る */
export async function ensureAuthUser(email: string): Promise<string | null> {
  if (isDemoMode()) return null;
  const admin = createClient(env.supabaseUrl, env.supabaseServiceKey, { auth: { persistSession: false } });
  const created = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (created.data.user) return created.data.user.id;
  // すでにある場合は探す
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(error.message);
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u.id;
    if (data.users.length < 200) break;
  }
  throw new Error(created.error?.message ?? 'アカウントを作れませんでした');
}

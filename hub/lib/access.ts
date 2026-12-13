// 役割ごとに「見える範囲」を決める。データを返す前に必ずここを通す。
// AI に渡すデータもここで絞る（その人が見られる範囲のデータしか使わない）。
import type { Profile, Role, Task, Digest } from './types';

const RANK: Record<Role, number> = { reception: 1, therapist: 2, director: 3, executive: 4, owner: 5 };

export function atLeast(p: Pick<Profile, 'role'>, role: Role): boolean {
  return RANK[p.role] >= RANK[role];
}

export function isAdmin(p: Pick<Profile, 'role'>): boolean {
  return p.role === 'owner';
}

/** 見られる拠点。null = すべて */
export function visibleClinics(p: Pick<Profile, 'role' | 'clinic'>): string[] | null {
  if (atLeast(p, 'executive')) return null;
  if (p.clinic === '全社') return null;
  return [p.clinic, '全社'];
}

/** タスクを見られるか */
export function canSeeTask(p: Profile, t: Task): boolean {
  const mine =
    !!p.notionUserId &&
    (t.assignees.includes(p.notionUserId) || t.requesters.includes(p.notionUserId) || t.ballHolders.includes(p.notionUserId));
  if (mine) return true;
  if (!atLeast(p, 'director')) return false; // 受付・施術者は自分に関係するものだけ
  const clinics = visibleClinics(p);
  return clinics === null || (t.clinic !== null && clinics.includes(t.clinic));
}

/** 今の Slack 通知（変化の感知・プランの追跡）を見られるか：院長以上、自院（＋全社）の分だけ */
export function canSeeDigest(p: Profile, d: Pick<Digest, 'clinic'>): boolean {
  if (!atLeast(p, 'director')) return false;
  const clinics = visibleClinics(p);
  if (clinics === null) return true;
  if (d.clinic === '全社') return false; // 運営委員会は全社幹部以上
  return clinics.includes(d.clinic);
}

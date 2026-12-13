import { isDemoMode } from '@/lib/config';
import { HttpError } from '@/lib/auth';
import { handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';
import { ROLE_LABEL } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  return handle(async () => {
    if (!isDemoMode()) throw new HttpError(404, 'ありません');
    const people = await runtime().store.listProfiles();
    return people.map((p) => ({ id: p.id, name: p.name, roleLabel: ROLE_LABEL[p.role] }));
  });
}

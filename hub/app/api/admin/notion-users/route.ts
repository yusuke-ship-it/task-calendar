import { requireAdmin } from '@/lib/auth';
import { handle } from '@/lib/http';
import { runtime } from '@/lib/runtime';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(async () => {
    await requireAdmin(req);
    return runtime().notion.listUsers();
  });
}

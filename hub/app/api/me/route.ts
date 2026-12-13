import { isAdmin } from '@/lib/access';
import { currentProfile } from '@/lib/auth';
import { env, isDemoMode, isProductionNotion } from '@/lib/config';
import { handle } from '@/lib/http';
import { ROLE_LABEL } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  return handle(async () => {
    const me = await currentProfile(req);
    return {
      profile: { id: me.id, name: me.name, role: me.role, roleLabel: ROLE_LABEL[me.role], clinic: me.clinic },
      isAdmin: isAdmin(me),
      demo: isDemoMode(),
      testData: !isProductionNotion(),
      vapidPublicKey: env.vapidPublicKey || null,
    };
  });
}

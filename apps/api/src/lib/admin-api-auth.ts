import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authConfig } from '@api/lib/auth';
import { hasAdminPermission, type AdminPermission } from '@api/lib/admin-permissions';
import { prisma } from '@api/lib/prisma';
import { isDemoEnvironment } from '@api/lib/demo-environment';

export async function authorizeAdminPermission(permission: AdminPermission) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) {
    return { response: NextResponse.json({ message: 'Sign in is required.' }, { status: 401 }) };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true, isDemo: true, disabledAt: true, mfaEnabledAt: true },
  });
  const demoAdminSession = user?.role === 'DEMO_ADMIN' && user.isDemo && isDemoEnvironment();
  if (!user || user.disabledAt || (!user.mfaEnabledAt && !demoAdminSession)
    || (user.role === 'DEMO_ADMIN' && !demoAdminSession)
    || !hasAdminPermission(user.role, permission)) {
    return { response: NextResponse.json({ message: 'You do not have permission to perform this action.' }, { status: 403 }) };
  }

  return { userId: session.user.id, role: user.role };
}

import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authConfig } from '@api/lib/auth';
import { prisma } from '@api/lib/prisma';
import { isDemoEnvironment } from '@api/lib/demo-environment';

const noStoreHeaders = { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' };

export async function authorizeRiderAccount() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) {
    return {
      response: NextResponse.json({ message: 'Sign in is required.' }, { status: 401, headers: noStoreHeaders }),
    };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      disabledAt: true,
      staffSetupRequired: true,
      emailVerified: true,
      password: true,
      mfaEnabledAt: true,
      isDemo: true,
      riderProfile: { select: { id: true, userId: true, active: true } },
    },
  });
  const rider = user?.riderProfile;
  if (user?.role !== 'RIDER' || user.disabledAt || user.staffSetupRequired || !user.emailVerified
    || (isDemoEnvironment()
      ? !user.isDemo
      : (!user.password || !user.mfaEnabledAt))
    || !rider?.active || rider.userId !== session.user.id) {
    return {
      response: NextResponse.json({ message: 'Active rider access is required.' }, { status: 403, headers: noStoreHeaders }),
    };
  }

  return { userId: session.user.id, riderId: rider.id };
}

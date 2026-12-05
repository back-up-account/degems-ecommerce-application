import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authConfig } from '@api/lib/auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

async function getRetention() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in is required.' }, { status: 401 });
  const [referral, loyalty] = await Promise.all([
    prisma.referralCode.upsert({
      where: { userId: session.user.id },
      create: { userId: session.user.id, code: `DG${session.user.id.replaceAll('-', '').slice(0, 8).toUpperCase()}` },
      update: {},
      include: { _count: { select: { referrals: true } } },
    }),
    prisma.loyaltyAccount.upsert({
      where: { userId: session.user.id },
      create: { userId: session.user.id },
      update: {},
      include: { transactions: { orderBy: { createdAt: 'desc' }, take: 10 } },
    }),
  ]);
  return NextResponse.json({
    referral: {
      code: referral.code,
      active: referral.active,
      trackedReferrals: referral._count.referrals,
      reward: { kind: referral.rewardKind, value: referral.rewardValue, status: 'placeholder' },
    },
    loyalty: {
      points: loyalty.points,
      tier: loyalty.tier,
      rewardMappings: loyalty.rewardMappings,
      payoutEnabled: false,
      redemptionEnabled: false,
      recentTransactions: loyalty.transactions,
    },
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export const GET = instrumentHttpHandler('/api/account/retention', 'GET', getRetention);

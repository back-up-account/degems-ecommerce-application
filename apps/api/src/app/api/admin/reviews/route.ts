import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

async function getPendingReviews() {
  const authorization = await authorizeAdminPermission('catalog.manage');
  if ('response' in authorization) return authorization.response;
  const reviews = await prisma.productReview.findMany({
    where: { moderatedAt: null },
    include: {
      product: { select: { name: true, slug: true } },
      user: { select: { name: true, email: true } },
    },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  return NextResponse.json({ reviews }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function patchReview(request: Request) {
  const authorization = await authorizeAdminPermission('catalog.manage');
  if ('response' in authorization) return authorization.response;
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in is required.' }, { status: 401 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = z.object({ reviewId: z.string().uuid(), approved: z.boolean() }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Choose a review and moderation decision.' }, { status: 400 });
  const result = await prisma.$transaction(async (transaction) => {
    const updated = await transaction.productReview.updateMany({
      where: { id: parsed.data.reviewId, moderatedAt: null },
      data: { approved: parsed.data.approved, moderatedAt: new Date() },
    });
    if (updated.count !== 1) return false;
    await transaction.auditLog.create({
      data: {
        actorId: authorization.userId,
        action: parsed.data.approved ? 'review.approved' : 'review.rejected',
        entityType: 'ProductReview',
        entityId: parsed.data.reviewId,
        details: { approved: parsed.data.approved },
      },
    });
    return true;
  });
  if (!result) return NextResponse.json({ message: 'Review not found or already moderated.' }, { status: 409 });
  return NextResponse.json({ approved: parsed.data.approved });
}

export const GET = instrumentHttpHandler('/api/admin/reviews', 'GET', getPendingReviews);
export const PATCH = instrumentHttpHandler('/api/admin/reviews', 'PATCH', patchReview);

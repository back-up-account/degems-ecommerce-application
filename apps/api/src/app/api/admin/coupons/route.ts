import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

const couponSchema = z.object({
  code: z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9_-]+$/).transform((value) => value.toUpperCase()),
  discountType: z.enum(['PERCENTAGE', 'AMOUNT_OFF', 'FREE_SHIPPING']),
  discountValue: z.number().int().nonnegative().max(2_147_483_647),
  minimumSubtotal: z.number().int().nonnegative().max(2_147_483_647).default(0),
  maximumDiscount: z.number().int().positive().max(2_147_483_647).nullable().default(null),
  usageLimit: z.number().int().positive().max(2_147_483_647).nullable().default(null),
  perCustomerLimit: z.number().int().positive().max(2_147_483_647).nullable().default(null),
  startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  endsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
}).strict().superRefine((input, context) => {
  if (input.startsAt >= input.endsAt) {
    context.addIssue({ code: 'custom', path: ['endsAt'], message: 'End time must be after the start time.' });
  }
  if (input.discountType === 'PERCENTAGE' && (input.discountValue <= 0 || input.discountValue >= 10_000)) {
    context.addIssue({ code: 'custom', path: ['discountValue'], message: 'Percentage discount must be between 1 and 99.99%.' });
  }
  if (input.discountType === 'AMOUNT_OFF' && input.discountValue <= 0) {
    context.addIssue({ code: 'custom', path: ['discountValue'], message: 'Fixed discount must be positive.' });
  }
  if (input.discountType === 'FREE_SHIPPING' && input.discountValue !== 0) {
    context.addIssue({ code: 'custom', path: ['discountValue'], message: 'Free-shipping coupons do not have a discount value.' });
  }
});

async function getCoupons() {
  const authorization = await authorizeAdminPermission('campaigns.manage');
  if ('response' in authorization) return authorization.response;
  const coupons = await prisma.coupon.findMany({
    include: { _count: { select: { redemptions: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({
    coupons: coupons.map(({ _count, ...coupon }) => ({
      ...coupon,
      usageCount: _count.redemptions,
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function postCoupon(request: Request) {
  const authorization = await authorizeAdminPermission('campaigns.manage');
  if ('response' in authorization) return authorization.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = couponSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Check the coupon details.', errors: parsed.error.flatten().fieldErrors }, { status: 400 });
  try {
    const coupon = await prisma.$transaction(async (transaction) => {
      const created = await transaction.coupon.create({ data: parsed.data });
      await transaction.auditLog.create({
        data: {
          actorId: authorization.userId,
          action: 'coupon.created',
          entityType: 'Coupon',
          entityId: created.id,
          details: { code: created.code, discountType: created.discountType },
        },
      });
      return created;
    });
    return NextResponse.json({ coupon }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ message: 'A coupon with this code already exists.' }, { status: 409 });
    }
    throw error;
  }
}

async function patchCoupon(request: Request) {
  const authorization = await authorizeAdminPermission('campaigns.manage');
  if ('response' in authorization) return authorization.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = z.object({ couponId: z.string().uuid(), active: z.boolean() }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Choose a coupon and a valid active state.' }, { status: 400 });
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in is required.' }, { status: 401 });
  const updated = await prisma.$transaction(async (transaction) => {
    const coupon = await transaction.coupon.updateMany({
      where: { id: parsed.data.couponId },
      data: { active: parsed.data.active },
    });
    if (coupon.count !== 1) return false;
    await transaction.auditLog.create({
      data: {
        actorId: session.user.id,
        action: parsed.data.active ? 'coupon.activated' : 'coupon.deactivated',
        entityType: 'Coupon',
        entityId: parsed.data.couponId,
        details: { active: parsed.data.active },
      },
    });
    return true;
  });
  if (!updated) return NextResponse.json({ message: 'Coupon not found.' }, { status: 404 });
  return NextResponse.json({ active: parsed.data.active });
}

export const GET = instrumentHttpHandler('/api/admin/coupons', 'GET', getCoupons);
export const POST = instrumentHttpHandler('/api/admin/coupons', 'POST', postCoupon);
export const PATCH = instrumentHttpHandler('/api/admin/coupons', 'PATCH', patchCoupon);

import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { publicApiThrottle } from '@api/lib/public-api-throttle';
import { prisma } from '@api/lib/prisma';

async function getReviews(request: Request, context: { params: Promise<{ slug: string }> }) {
  const throttled = await publicApiThrottle(request, 'reviews-read', 60, 60 * 1000);
  if (throttled) return throttled;

  const { slug } = await context.params;
  const product = await prisma.product.findFirst({ where: { slug, published: true }, select: { id: true } });
  if (!product) return NextResponse.json({ message: 'Product not found.' }, { status: 404 });
  const [reviews, aggregate] = await Promise.all([
    prisma.productReview.findMany({
      where: { productId: product.id, approved: true },
      select: { id: true, rating: true, title: true, body: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.productReview.aggregate({
      where: { productId: product.id, approved: true },
      _avg: { rating: true },
      _count: { _all: true },
    }),
  ]);
  return NextResponse.json({
    reviews,
    rating: { average: aggregate._avg.rating, count: aggregate._count._all },
  }, { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } });
}

async function postReview(request: Request, context: { params: Promise<{ slug: string }> }) {
  const throttled = await publicApiThrottle(request, 'reviews-write', 10, 60 * 1000);
  if (throttled) return throttled;
  if (Number(request.headers.get('content-length') ?? 0) > 4096) {
    return NextResponse.json({ message: 'Check the review details.' }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const session = await getServerSession(authConfig);
  if (!session?.user.id)   return NextResponse.json({ message: 'Sign in to leave a review.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  if (session.user.role !== 'CUSTOMER') return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = z.object({
    orderId: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    title: z.string().trim().max(120).optional(),
    body: z.string().trim().min(10).max(2000),
  }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Check the review details.' }, { status: 400 });
  const { slug } = await context.params;
  const product = await prisma.product.findFirst({ where: { slug, published: true }, select: { id: true } });
  if (!product) return NextResponse.json({ message: 'Product not found.' }, { status: 404 });
  const duplicate = await prisma.productReview.findFirst({
    where: { productId: product.id, userId: session.user.id },
    select: { id: true },
  });
  if (duplicate) return NextResponse.json({ message: 'You have already reviewed this product.' }, { status: 409 });
  const eligibleOrder = await prisma.order.findFirst({
    where: {
      id: parsed.data.orderId,
      userId: session.user.id,
      payment: { is: { status: 'confirmed' } },
      items: { some: { productId: product.id } },
      OR: [
        { status: 'delivered' },
        { fulfillmentEvents: { some: { status: 'DELIVERED' } } },
        { dispatchAssignments: { some: { status: 'DELIVERED' } } },
      ],
    },
    select: { id: true },
  });
  if (!eligibleOrder) {
    return NextResponse.json({ message: 'Reviews are available only for delivered products purchased with this account.' }, { status: 403 });
  }
  try {
    const review = await prisma.$transaction(async (transaction) => {
      const created = await transaction.productReview.create({
        data: {
          productId: product.id,
          userId: session.user.id,
          orderId: eligibleOrder.id,
          rating: parsed.data.rating,
          title: parsed.data.title || null,
          body: parsed.data.body,
        },
        select: { id: true, rating: true, approved: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: session.user.id,
          action: 'review.submitted',
          entityType: 'ProductReview',
          entityId: created.id,
          details: { productId: product.id, orderId: eligibleOrder.id },
        },
      });
      return created;
    });
    return NextResponse.json({ review }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ message: 'You have already reviewed this product.' }, { status: 409 });
    }
    throw error;
  }
}

export const GET = instrumentHttpHandler('/api/catalog/products/[slug]/reviews', 'GET', getReviews);
export const POST = instrumentHttpHandler('/api/catalog/products/[slug]/reviews', 'POST', postReview);

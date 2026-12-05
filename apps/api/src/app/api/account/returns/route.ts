import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

const requestSchema = z.object({
  orderId: z.string().uuid(),
  reason: z.string().trim().min(10).max(2000),
  items: z.array(z.object({
    orderItemId: z.string().uuid(),
    quantity: z.number().int().positive().max(100),
  }).strict()).min(1).max(50),
}).strict().superRefine((request, context) => {
  const ids = request.items.map((item) => item.orderItemId);
  if (new Set(ids).size !== ids.length) {
    context.addIssue({ code: 'custom', path: ['items'], message: 'Each order item may only be selected once.' });
  }
});

async function getReturns() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in to view return requests.' }, { status: 401 });
  if (session.user.role !== 'CUSTOMER') return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });
  const returnRequests = await prisma.returnRequest.findMany({
    where: { customerId: session.user.id },
    include: { items: true },
    orderBy: { createdAt: 'desc' },
  });
  return NextResponse.json({ returnRequests }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function postReturn(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in to request a return.' }, { status: 401 });
  if (session.user.role !== 'CUSTOMER') return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Check the return request details.', errors: parsed.error.flatten().fieldErrors }, { status: 400 });

  const order = await prisma.order.findFirst({
    where: { id: parsed.data.orderId, userId: session.user.id },
    select: {
      id: true,
      status: true,
      items: { select: { id: true, quantity: true } },
      fulfillmentEvents: { where: { status: 'DELIVERED', customerVisible: true }, select: { id: true }, take: 1 },
    },
  });
  if (!order) return NextResponse.json({ message: 'Order not found.' }, { status: 404 });
  if (order.status !== 'delivered' && order.fulfillmentEvents.length === 0) {
    return NextResponse.json({ message: 'Returns can only be requested for delivered orders.' }, { status: 409 });
  }
  const quantities = new Map(order.items.map((item) => [item.id, item.quantity]));
  if (parsed.data.items.some((item) => !quantities.has(item.orderItemId)
    || item.quantity > (quantities.get(item.orderItemId) ?? 0))) {
    return NextResponse.json({ message: 'Return quantities must match items and quantities in this order.' }, { status: 400 });
  }

  try {
    const returnRequest = await prisma.$transaction(async (transaction) => {
      const activeReturns = await transaction.returnRequest.findMany({
        where: {
          orderId: order.id,
          customerId: session.user.id,
          status: { in: ['PENDING', 'APPROVED', 'REFUNDED'] },
        },
        select: { items: { select: { orderItemId: true, quantity: true } } },
      });
      const alreadyReturned = new Map<string, number>();
      for (const previous of activeReturns) {
        for (const item of previous.items) {
          alreadyReturned.set(item.orderItemId, (alreadyReturned.get(item.orderItemId) ?? 0) + item.quantity);
        }
      }
      if (parsed.data.items.some((item) => item.quantity
        + (alreadyReturned.get(item.orderItemId) ?? 0) > (quantities.get(item.orderItemId) ?? 0))) {
        throw new ReturnRequestConflictError();
      }

      const created = await transaction.returnRequest.create({
        data: {
          orderId: order.id,
          customerId: session.user.id,
          reason: parsed.data.reason,
          items: { create: parsed.data.items },
        },
        include: { items: true },
      });
      await transaction.auditLog.create({
        data: {
          actorId: session.user.id,
          action: 'return.requested',
          entityType: 'ReturnRequest',
          entityId: created.id,
          details: { orderId: order.id, items: parsed.data.items },
        },
      });
      return created;
    }, { isolationLevel: 'Serializable' });
    return NextResponse.json({ returnRequest }, { status: 201 });
  } catch (error) {
    if (error instanceof ReturnRequestConflictError) {
      return NextResponse.json({ message: 'Some selected quantities are already under return or have been returned.' }, { status: 409 });
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json({ message: 'Return status changed at the same time. Reload and try again.' }, { status: 409 });
    }
    throw error;
  }
}

class ReturnRequestConflictError extends Error {}

export const GET = instrumentHttpHandler('/api/account/returns', 'GET', getReturns);
export const POST = instrumentHttpHandler('/api/account/returns', 'POST', postReturn);

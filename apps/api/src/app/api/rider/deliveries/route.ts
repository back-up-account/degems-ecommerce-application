import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FulfillmentOperationError, performFulfillmentOperation } from '@api/lib/fulfillment-operations';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';
import { authorizeRiderAccount } from '@api/lib/rider-api-auth';

const noStoreHeaders = { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' };

const riderActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept_dispatch'), assignmentId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('collect_dispatch'), assignmentId: z.string().uuid() }).strict(),
  z.object({
    action: z.literal('update_dispatch'),
    assignmentId: z.string().uuid(),
    status: z.enum(['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'FAILED', 'RESCHEDULED']),
    note: z.string().trim().max(1000).optional(),
    rescheduledAt: z.string().datetime({ offset: true }).optional(),
  }).strict().superRefine((input, context) => {
    if (input.status === 'RESCHEDULED' && !input.rescheduledAt) {
      context.addIssue({ code: 'custom', message: 'A new delivery appointment is required.', path: ['rescheduledAt'] });
    }
  }),
  z.object({
    action: z.literal('confirm_handover'),
    assignmentId: z.string().uuid(),
    recipientName: z.string().trim().min(2).max(120).optional(),
    confirmationCode: z.string().trim().min(4).max(32).optional(),
    proofReference: z.string().trim().max(255).optional(),
  }).strict(),
]);

async function getRiderDeliveries() {
  const authorization = await authorizeRiderAccount();
  if ('response' in authorization) return authorization.response;

  const assignments = await prisma.dispatchAssignment.findMany({
    where: { riderId: authorization.riderId, status: { not: 'REASSIGNED' } },
    orderBy: { createdAt: 'desc' },
    take: 100,
    select: {
      id: true,
      status: true,
      createdAt: true,
      acceptedAt: true,
      collectedAt: true,
      deliveredAt: true,
      order: {
        select: {
          id: true,
          status: true,
          createdAt: true,
          deliveryMethod: true,
          deliveryZoneName: true,
          deliveryAddress: true,
          deliveryDeadlineAt: true,
          customerName: true,
          customerPhone: true,
          items: { select: { name: true, variantName: true, quantity: true } },
        },
      },
    },
  });

  return NextResponse.json({ assignments }, { headers: noStoreHeaders });
}

async function patchRiderDelivery(request: Request) {
  const authorization = await authorizeRiderAccount();
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400, headers: noStoreHeaders });
  }
  const parsed = riderActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Choose a valid delivery action and required details.' }, { status: 400, headers: noStoreHeaders });
  }

  const assignment = await prisma.dispatchAssignment.findFirst({
    where: {
      id: parsed.data.assignmentId,
      riderId: authorization.riderId,
      status: { not: 'REASSIGNED' },
    },
    select: { id: true, orderId: true },
  });
  if (!assignment) {
    return NextResponse.json({ message: 'Delivery assignment not found.' }, { status: 404, headers: noStoreHeaders });
  }

  try {
    const operation = parsed.data.action === 'update_dispatch'
      ? {
        action: parsed.data.action,
        orderId: assignment.orderId,
        status: parsed.data.status,
        note: parsed.data.note,
        rescheduledAt: parsed.data.rescheduledAt,
      }
      : parsed.data.action === 'confirm_handover'
        ? {
          action: parsed.data.action,
          orderId: assignment.orderId,
          recipientName: parsed.data.recipientName,
          confirmationCode: parsed.data.confirmationCode,
          proofReference: parsed.data.proofReference,
        }
        : { action: parsed.data.action, orderId: assignment.orderId };
    const result = await performFulfillmentOperation({
      ...operation,
    }, authorization.userId, {
      expectedAssignmentId: assignment.id,
      riderId: authorization.riderId,
    });
    const response = parsed.data.action === 'confirm_handover'
      ? { status: 'DELIVERED' }
      : result;
    return NextResponse.json(response, { headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof FulfillmentOperationError) {
      return NextResponse.json({ message: error.message }, { status: error.status, headers: noStoreHeaders });
    }
    throw error;
  }
}

export const GET = instrumentHttpHandler('/api/rider/deliveries', 'GET', getRiderDeliveries);
export const PATCH = instrumentHttpHandler('/api/rider/deliveries', 'PATCH', patchRiderDelivery);

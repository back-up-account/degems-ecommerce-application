import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { hasAdminPermission } from '@api/lib/admin-permissions';
import { isDemoEnvironment } from '@api/lib/demo-environment';
import { FulfillmentOperationError, performFulfillmentOperation } from '@api/lib/fulfillment-operations';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('forward_packaging'), orderId: z.string().uuid(), staffId: z.string().uuid().optional() }).strict(),
  z.object({ action: z.literal('reassign_packaging'), orderId: z.string().uuid(), staffId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('start_packaging'), orderId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('report_packaging_issue'), orderId: z.string().uuid(), note: z.string().trim().min(5).max(1000) }).strict(),
  z.object({ action: z.literal('complete_packaging'), orderId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('ready_for_dispatch'), orderId: z.string().uuid() }).strict(),
  z.object({
    action: z.literal('create_rider'),
    riderId: z.string().uuid().optional(),
    userId: z.string().uuid().optional(),
    name: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(8).max(32),
    vehicleType: z.string().trim().max(100).optional(),
    vehiclePlate: z.string().trim().max(30).optional(),
  }).strict(),
  z.object({
    action: z.literal('link_rider_account'),
    riderId: z.string().uuid(),
    userId: z.string().uuid(),
  }).strict(),
  z.object({ action: z.literal('assign_rider'), orderId: z.string().uuid(), riderId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('reassign_rider'), orderId: z.string().uuid(), riderId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('accept_dispatch'), orderId: z.string().uuid() }).strict(),
  z.object({ action: z.literal('collect_dispatch'), orderId: z.string().uuid() }).strict(),
  z.object({
    action: z.literal('update_dispatch'),
    orderId: z.string().uuid(),
    status: z.enum(['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'FAILED', 'RESCHEDULED']),
    note: z.string().trim().max(1000).optional(),
    rescheduledAt: z.string().datetime({ offset: true }).optional(),
  }).strict().superRefine((input, context) => {
    if (input.status === 'RESCHEDULED' && !input.rescheduledAt) {
      context.addIssue({ code: 'custom', message: 'A new delivery appointment is required.', path: ['rescheduledAt'] });
    }
  }),
  z.object({
    action: z.literal('confirm_pickup_handover'),
    orderId: z.string().uuid(),
    recipientName: z.string().trim().min(2).max(120).optional(),
  }).strict(),
  z.object({
    action: z.literal('confirm_handover'),
    orderId: z.string().uuid(),
    recipientName: z.string().trim().min(2).max(120).optional(),
    confirmationCode: z.string().trim().min(4).max(32).optional(),
    proofReference: z.string().trim().max(255).optional(),
  }).strict(),
]);

async function patchFulfillment(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Choose a valid fulfillment action and required details.' }, { status: 400 });
  }

  let permission: 'fulfillment.overview' | 'packaging.assign' | 'packaging.manage' | 'dispatch.manage' | 'staff.manage';
  if (parsed.data.action === 'link_rider_account') {
    permission = 'staff.manage';
  } else if (parsed.data.action === 'create_rider' || parsed.data.action === 'assign_rider' || parsed.data.action === 'reassign_rider') {
    permission = 'dispatch.manage';
  } else if (parsed.data.action === 'forward_packaging' || parsed.data.action === 'reassign_packaging') {
    permission = 'packaging.assign';
  } else if ([
    'start_packaging',
    'report_packaging_issue',
    'complete_packaging',
    'ready_for_dispatch',
    'confirm_pickup_handover',
  ].includes(parsed.data.action)) {
    permission = 'packaging.manage';
  } else if ([
    'accept_dispatch',
    'collect_dispatch',
    'update_dispatch',
    'confirm_handover',
  ].includes(parsed.data.action)) {
    permission = 'dispatch.manage';
  } else {
    permission = 'fulfillment.overview';
  }

  const authorization = await authorizeAdminPermission(permission);
  if ('response' in authorization) return authorization.response;

  try {
    const result = await performFulfillmentOperation(parsed.data, authorization.userId);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof FulfillmentOperationError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    throw error;
  }
}

async function getFulfillment() {
  const authorization = await authorizeAdminPermission('fulfillment.overview');
  if ('response' in authorization) return authorization.response;

  if (authorization.role === 'PACKAGING_STAFF') {
    const packagingStaff = await prisma.user.findUnique({
      where: { id: authorization.userId },
      select: {
        role: true,
        disabledAt: true,
        staffSetupRequired: true,
        emailVerified: true,
        password: true,
        mfaEnabledAt: true,
      },
    });
    if (!packagingStaff || packagingStaff.role !== 'PACKAGING_STAFF' || packagingStaff.disabledAt
      || packagingStaff.staffSetupRequired || !packagingStaff.emailVerified
      || !packagingStaff.password || !packagingStaff.mfaEnabledAt) {
      return NextResponse.json({ message: 'Active packaging staff access is required.' }, { status: 403 });
    }

    const orders = await prisma.order.findMany({
      where: {
        payment: { status: 'confirmed' },
        packaging: { assignedStaffId: authorization.userId },
      },
      select: {
        id: true,
        status: true,
        createdAt: true,
        deliveryMethod: true,
        deliveryZoneName: true,
        deliveryAddress: true,
        pickupLocationSnapshot: true,
        customerName: true,
        customerPhone: true,
        items: { select: { id: true, name: true, variantName: true, quantity: true } },
        packaging: {
          select: {
            id: true,
            status: true,
            assignedStaffId: true,
            issueNote: true,
            assignedAt: true,
            startedAt: true,
            completedAt: true,
            readyAt: true,
            assignedStaff: { select: { id: true, name: true } },
          },
        },
        fulfillmentEvents: {
          orderBy: { createdAt: 'asc' },
          select: { status: true, createdAt: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return NextResponse.json({ orders }, { headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' } });
  }

  const [orders, riders, settings, availableRiderAccounts, availablePackagingStaff] = await Promise.all([
    prisma.order.findMany({
      where: { payment: { status: 'confirmed' } },
      include: {
        items: { select: { id: true, name: true, variantName: true, quantity: true, unitPrice: true } },
        payment: { select: { status: true, reference: true, confirmedAt: true } },
        packaging: { include: { assignedStaff: { select: { id: true, name: true } } } },
        dispatchAssignments: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { rider: { select: { id: true, name: true, phone: true, active: true } } },
        },
        deliveryAttempts: { orderBy: { occurredAt: 'desc' }, take: 10 },
        handover: true,
        fulfillmentEvents: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    }),
    prisma.dispatchRider.findMany({
      where: { active: true },
      orderBy: { name: 'asc' },
      include: {
        user: {
          select: {
            role: true,
            disabledAt: true,
            staffSetupRequired: true,
            mfaEnabledAt: true,
            emailVerified: true,
            password: true,
          },
        },
        assignments: { select: { id: true }, take: 1 },
      },
    }),
    prisma.shippingSettings.findUnique({ where: { id: 1 }, select: { deliveryDeadlineDays: true } }),
    hasAdminPermission(authorization.role, 'staff.manage')
      ? prisma.user.findMany({
        where: {
          role: 'RIDER',
          disabledAt: null,
          staffSetupRequired: false,
          mfaEnabledAt: { not: null },
          emailVerified: { not: null },
          password: { not: null },
          riderProfile: null,
        },
        orderBy: [{ name: 'asc' }, { email: 'asc' }],
        select: { id: true, name: true, email: true },
      })
      : Promise.resolve([]),
    hasAdminPermission(authorization.role, 'packaging.assign')
      ? prisma.user.findMany({
        where: {
          role: 'PACKAGING_STAFF',
          disabledAt: null,
          staffSetupRequired: false,
          mfaEnabledAt: { not: null },
          emailVerified: { not: null },
          password: { not: null },
        },
        orderBy: [{ name: 'asc' }, { email: 'asc' }],
        select: { id: true, name: true, email: true },
      })
      : Promise.resolve([]),
  ]);

  return NextResponse.json({
    orders,
    riders: riders.map(({ user, assignments, ...rider }) => ({
      ...rider,
      accountReady: Boolean(user && user.role === 'RIDER' && !user.disabledAt
        && !user.staffSetupRequired && user.mfaEnabledAt && user.emailVerified && user.password)
        || (authorization.role === 'DEMO_ADMIN' && isDemoEnvironment() && !rider.userId),
      accountLinkEligible: assignments.length === 0,
    })),
    availableRiderAccounts,
    availablePackagingStaff,
    deliveryDeadlineDays: settings?.deliveryDeadlineDays ?? 3,
  }, { headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' } });
}

export const GET = instrumentHttpHandler('/api/admin/fulfillment', 'GET', getFulfillment);
export const PATCH = instrumentHttpHandler('/api/admin/fulfillment', 'PATCH', patchFulfillment);

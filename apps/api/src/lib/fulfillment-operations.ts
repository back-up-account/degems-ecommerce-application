import { Prisma, type FulfillmentEventStatus } from '@prisma/client';
import { createHash } from 'node:crypto';
import { prisma } from '@api/lib/prisma';
import { enqueueOrderNotification } from '@api/lib/notifications';
import { isDemoEnvironment } from '@api/lib/demo-environment';

export class FulfillmentOperationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'FulfillmentOperationError';
  }
}

type FulfillmentAction =
  | { action: 'forward_packaging'; orderId: string; staffId?: string }
  | { action: 'reassign_packaging'; orderId: string; staffId: string }
  | { action: 'start_packaging'; orderId: string }
  | { action: 'report_packaging_issue'; orderId: string; note: string }
  | { action: 'complete_packaging'; orderId: string }
  | { action: 'ready_for_dispatch'; orderId: string }
  | { action: 'create_rider'; riderId?: string; userId?: string; name: string; phone: string; vehicleType?: string; vehiclePlate?: string }
  | { action: 'link_rider_account'; riderId: string; userId: string }
  | { action: 'assign_rider'; orderId: string; riderId: string }
  | { action: 'reassign_rider'; orderId: string; riderId: string }
  | { action: 'accept_dispatch'; orderId: string }
  | { action: 'collect_dispatch'; orderId: string }
  | { action: 'update_dispatch'; orderId: string; status: 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'FAILED' | 'RESCHEDULED'; note?: string; rescheduledAt?: string }
  | { action: 'confirm_pickup_handover'; orderId: string; recipientName?: string }
  | { action: 'confirm_handover'; orderId: string; recipientName?: string; confirmationCode?: string; proofReference?: string };

export type FulfillmentOperationOptions = {
  expectedAssignmentId?: string;
  riderId?: string;
};

async function recordEvent(
  transaction: Prisma.TransactionClient,
  orderId: string,
  status: FulfillmentEventStatus,
  actorId: string,
  actorRole: string,
  description?: string,
  metadata: {
    assignmentId?: string;
    previousAssignmentId?: string;
    previousAssigneeId?: string;
    newAssigneeId?: string;
    previousState?: string;
    newState?: string;
    customerVisible?: boolean;
  } = {},
) {
  await transaction.fulfillmentEvent.create({
    data: {
      orderId,
      status,
      actorId,
      description,
      customerVisible: metadata.customerVisible ?? true,
    },
  });
  await transaction.auditLog.create({
    data: {
      actorId,
      action: 'order.fulfillment.event',
      entityType: 'Order',
      entityId: orderId,
      details: {
        status,
        actorRole,
        orderId,
        ...(metadata.assignmentId ? { assignmentId: metadata.assignmentId } : {}),
        ...(metadata.previousAssignmentId ? { previousAssignmentId: metadata.previousAssignmentId } : {}),
        ...(metadata.previousAssigneeId ? { previousAssigneeId: metadata.previousAssigneeId } : {}),
        ...(metadata.newAssigneeId ? { newAssigneeId: metadata.newAssigneeId } : {}),
        ...(metadata.previousState ? { previousState: metadata.previousState } : {}),
        ...(metadata.newState ? { newState: metadata.newState } : {}),
        ...(description ? { description } : {}),
      },
    },
  });
}

async function notify(
  transaction: Prisma.TransactionClient,
  orderId: string,
  status: string,
  customerEmail: string | null,
  details: Prisma.InputJsonObject = {},
) {
  const payload = { status, ...details };
  await enqueueOrderNotification(transaction, {
    orderId,
    eventType: 'fulfillment_status_changed',
    channel: 'webhook',
    payload,
  });
  if (customerEmail) {
    await enqueueOrderNotification(transaction, {
      orderId,
      eventType: 'fulfillment_status_changed',
      channel: 'email',
      recipient: customerEmail,
      payload,
    });
  }
}

async function validateRiderAccountLink(
  transaction: Prisma.TransactionClient,
  userId: string,
  riderId?: string,
) {
  const user = await transaction.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      disabledAt: true,
      staffSetupRequired: true,
      mfaEnabledAt: true,
      emailVerified: true,
      password: true,
      riderProfile: { select: { id: true } },
    },
  });
  if (!user || user.role !== 'RIDER' || user.disabledAt || user.staffSetupRequired || !user.mfaEnabledAt
    || !user.emailVerified || !user.password) {
    throw new FulfillmentOperationError('Choose an active rider account with completed MFA onboarding.', 400);
  }
  if (user.riderProfile && user.riderProfile.id !== riderId) {
    throw new FulfillmentOperationError('This rider account is already linked to another dispatch rider.', 409);
  }
}

async function validatePackagingStaffAccount(
  transaction: Prisma.TransactionClient,
  userId: string,
) {
  const user = await transaction.user.findUnique({
    where: { id: userId },
    select: {
      role: true,
      disabledAt: true,
      staffSetupRequired: true,
      mfaEnabledAt: true,
      emailVerified: true,
      password: true,
    },
  });
  if (!user || user.role !== 'PACKAGING_STAFF' || user.disabledAt || user.staffSetupRequired
    || !user.mfaEnabledAt || !user.emailVerified || !user.password) {
    throw new FulfillmentOperationError('Choose an active packaging staff account with completed onboarding.', 400);
  }
}

async function ensureRiderHasNoAssignments(transaction: Prisma.TransactionClient, riderId: string) {
  const assignment = await transaction.dispatchAssignment.findFirst({
    where: { riderId },
    select: { id: true },
  });
  if (assignment) {
    throw new FulfillmentOperationError(
      'This rider has assignment history. Create a new rider record to avoid transferring access to past deliveries.',
      409,
    );
  }
}

export async function performFulfillmentOperation(
  input: FulfillmentAction,
  actorId: string,
  options: FulfillmentOperationOptions = {},
) {
  try {
    return await prisma.$transaction(async (transaction) => {
    const actor = await transaction.user.findUnique({
      where: { id: actorId },
      select: {
        role: true,
        disabledAt: true,
        staffSetupRequired: true,
        emailVerified: true,
        password: true,
        mfaEnabledAt: true,
        riderProfile: { select: { id: true, userId: true, active: true } },
      },
    });
    if (!actor || actor.disabledAt || actor.staffSetupRequired) {
      throw new FulfillmentOperationError('Authenticated staff account is unavailable.', 403);
    }
    if (actor.role === 'PACKAGING_STAFF'
      && (!actor.emailVerified || !actor.password || !actor.mfaEnabledAt)) {
      throw new FulfillmentOperationError('Completed packaging staff onboarding is required.', 403);
    }

    const riderAction = [
      'accept_dispatch',
      'collect_dispatch',
      'update_dispatch',
      'confirm_handover',
    ].includes(input.action);
    if (actor.role === 'RIDER') {
      if (!riderAction || !actor.riderProfile?.active || actor.riderProfile.userId !== actorId) {
        throw new FulfillmentOperationError('Active rider access is required for this action.', 403);
      }
    }
    if (options.riderId && (
      actor.role !== 'RIDER'
      || actor.riderProfile?.id !== options.riderId
      || !actor.riderProfile.active
      || actor.riderProfile.userId !== actorId
    )) {
      throw new FulfillmentOperationError('Active rider access is required for this action.', 403);
    }

    if (input.action === 'link_rider_account') {
      if (actor.role !== 'ADMIN') {
        throw new FulfillmentOperationError('Only an administrator can link rider accounts.', 403);
      }
      const rider = await transaction.dispatchRider.findUnique({
        where: { id: input.riderId },
        select: { id: true, userId: true, active: true },
      });
      if (!rider) throw new FulfillmentOperationError('Dispatch rider not found.', 404);
      if (!rider.active) throw new FulfillmentOperationError('Enable this dispatch rider before linking an account.', 409);
      await validateRiderAccountLink(transaction, input.userId, rider.id);
      if (rider.userId === input.userId) return { rider, unchanged: true };
      await ensureRiderHasNoAssignments(transaction, rider.id);

      const updated = await transaction.dispatchRider.updateMany({
        where: { id: rider.id, userId: rider.userId, active: true },
        data: { userId: input.userId },
      });
      if (updated.count !== 1) {
        throw new FulfillmentOperationError('The dispatch rider changed. Reload and retry.', 409);
      }
      await transaction.auditLog.create({
        data: {
          actorId,
          action: 'dispatch.rider.account.linked',
          entityType: 'DispatchRider',
          entityId: rider.id,
          details: {
            actorRole: actor.role,
            previousAccountId: rider.userId,
            newAccountId: input.userId,
            previousState: rider.userId ? 'LINKED' : 'UNLINKED',
            newState: 'LINKED',
          },
        },
      });
      return { rider: { ...rider, userId: input.userId }, unchanged: false };
    }

    if (input.action === 'create_rider') {
      if (input.userId) {
        if (actor.role !== 'ADMIN') {
          throw new FulfillmentOperationError('Only an administrator can link rider accounts.', 403);
        }
        await validateRiderAccountLink(transaction, input.userId, input.riderId);
      }
      if (input.riderId) {
        const previousRider = await transaction.dispatchRider.findUnique({
          where: { id: input.riderId },
          select: { active: true, userId: true },
        });
        if (!previousRider) throw new FulfillmentOperationError('Dispatch rider not found.', 404);
        if (input.userId && previousRider.userId !== input.userId) {
          await ensureRiderHasNoAssignments(transaction, input.riderId);
        }
        const rider = await transaction.dispatchRider.update({
          where: { id: input.riderId },
          data: {
            ...(input.userId ? { userId: input.userId } : {}),
            name: input.name,
            phone: input.phone,
            vehicleType: input.vehicleType || null,
            vehiclePlate: input.vehiclePlate || null,
            active: true,
          },
        });
        await transaction.auditLog.create({
          data: {
            actorId,
            action: 'dispatch.rider.updated',
            entityType: 'DispatchRider',
            entityId: rider.id,
            details: {
              actorRole: actor.role,
              previousState: previousRider.active ? 'ACTIVE' : 'INACTIVE',
              newState: rider.active ? 'ACTIVE' : 'INACTIVE',
            },
          },
        });
        return { rider };
      }
      const rider = await transaction.dispatchRider.create({
        data: {
          ...(input.userId ? { userId: input.userId } : {}),
          name: input.name,
          phone: input.phone,
          vehicleType: input.vehicleType || null,
          vehiclePlate: input.vehiclePlate || null,
        },
      });
      await transaction.auditLog.create({
        data: {
          actorId,
          action: 'dispatch.rider.created',
          entityType: 'DispatchRider',
          entityId: rider.id,
          details: {
            actorRole: actor.role,
            name: rider.name,
            vehicleType: rider.vehicleType,
            vehiclePlate: rider.vehiclePlate,
            previousState: null,
            newState: rider.active ? 'ACTIVE' : 'INACTIVE',
          },
        },
      });
      return { rider };
    }

    const order = await transaction.order.findUnique({
      where: { id: input.orderId },
      select: {
        id: true,
        status: true,
        deliveryMethod: true,
        customerEmail: true,
        payment: { select: { status: true } },
        packaging: true,
        dispatchAssignments: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: { rider: { select: { id: true, userId: true, active: true } } },
        },
        handover: { select: { orderId: true } },
      },
    });
    if (!order) throw new FulfillmentOperationError('Order not found.', 404);
    if (order.payment?.status !== 'confirmed') {
      throw new FulfillmentOperationError('Only orders with confirmed payment can enter fulfillment.', 409);
    }
    if (order.status === 'delivered' || order.handover) {
      throw new FulfillmentOperationError('A completed delivery cannot be reopened.', 409);
    }

    if (input.action === 'forward_packaging') {
      if (actor.role !== 'ADMIN' && !(actor.role === 'DEMO_ADMIN' && isDemoEnvironment())) {
        throw new FulfillmentOperationError('Only an administrator can assign new packaging work.', 403);
      }
      if (order.status !== 'confirmed' && order.status !== 'processing') {
        throw new FulfillmentOperationError('Only an awaiting-processing or processing order can be forwarded to packaging.', 409);
      }
      if (order.packaging) {
        throw new FulfillmentOperationError('This order already has packaging work. Use the reassignment action instead.', 409);
      }
      const demoUnassignedPackaging = actor.role === 'DEMO_ADMIN' && isDemoEnvironment() && !input.staffId;
      if (!input.staffId && !demoUnassignedPackaging) {
        throw new FulfillmentOperationError('Choose an eligible packaging staff member.', 400);
      }
      if (input.staffId) await validatePackagingStaffAccount(transaction, input.staffId);

      const packaging = await transaction.orderPackaging.create({
        data: { orderId: order.id, assignedStaffId: input.staffId ?? null, status: 'ASSIGNED' },
      });
      const updated = await transaction.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: 'processing' },
      });
      if (updated.count !== 1) {
        throw new FulfillmentOperationError('Order status changed at the same time. Reload and retry.', 409);
      }
      await recordEvent(transaction, order.id, 'FORWARD_TO_PACKAGING', actorId, actor.role, 'Order forwarded to packaging.', {
        previousState: order.status,
        newState: 'processing',
        ...(input.staffId ? { newAssigneeId: input.staffId } : {}),
      });
      await notify(transaction, order.id, 'FORWARD_TO_PACKAGING', order.customerEmail);
      return { packaging, status: 'processing' };
    }

    if (input.action === 'reassign_packaging') {
      if (actor.role !== 'ADMIN' && !(actor.role === 'DEMO_ADMIN' && isDemoEnvironment())) {
        throw new FulfillmentOperationError('Only an administrator can reassign packaging work.', 403);
      }
      if (order.status !== 'processing' || !order.packaging
        || !['ASSIGNED', 'IN_PROGRESS', 'ISSUE_REPORTED'].includes(order.packaging.status)) {
        throw new FulfillmentOperationError('Only incomplete packaging work can be reassigned.', 409);
      }
      if (order.packaging.assignedStaffId === input.staffId) {
        throw new FulfillmentOperationError('Choose a different packaging staff member.', 409);
      }
      await validatePackagingStaffAccount(transaction, input.staffId);

      const previousStatus = order.packaging.status;
      const nextStatus = previousStatus === 'ISSUE_REPORTED' ? 'IN_PROGRESS' : previousStatus;
      const updated = await transaction.orderPackaging.updateMany({
        where: {
          orderId: order.id,
          assignedStaffId: order.packaging.assignedStaffId,
          status: previousStatus,
        },
        data: {
          assignedStaffId: input.staffId,
          assignedAt: new Date(),
          status: nextStatus,
          issueNote: null,
        },
      });
      if (updated.count !== 1) {
        throw new FulfillmentOperationError('Packaging assignment changed at the same time. Reload and retry.', 409);
      }
      const packaging = await transaction.orderPackaging.findUniqueOrThrow({ where: { orderId: order.id } });
      await recordEvent(transaction, order.id, 'FORWARD_TO_PACKAGING', actorId, actor.role, 'Packaging assignment reassigned.', {
        previousAssigneeId: order.packaging.assignedStaffId ?? undefined,
        newAssigneeId: input.staffId,
        previousState: previousStatus,
        newState: nextStatus,
        customerVisible: false,
      });
      return { packaging };
    }

    if (input.action === 'confirm_pickup_handover') {
      const isAdmin = actor.role === 'ADMIN'
        || (actor.role === 'DEMO_ADMIN' && isDemoEnvironment());
      const isAssignedPackager = actor.role === 'PACKAGING_STAFF'
        && order.packaging?.assignedStaffId === actorId;
      if (!isAdmin && !isAssignedPackager) {
        throw new FulfillmentOperationError('Assigned packaging staff or an administrator must confirm pickup handover.', 403);
      }
      if (order.deliveryMethod !== 'pickup' || order.status !== 'ready_for_dispatch'
        || order.packaging?.status !== 'READY_FOR_DISPATCH') {
        throw new FulfillmentOperationError('Only a pickup order ready for collection can be handed over.', 409);
      }

      const handover = await transaction.deliveryHandover.create({
        data: {
          orderId: order.id,
          actorId,
          recipientName: input.recipientName || null,
        },
      });
      const updated = await transaction.order.updateMany({
        where: { id: order.id, status: 'ready_for_dispatch' },
        data: { status: 'delivered' },
      });
      if (updated.count !== 1) {
        throw new FulfillmentOperationError('This pickup order has already changed.', 409);
      }
      await recordEvent(transaction, order.id, 'DELIVERED', actorId, actor.role, 'Pickup handover confirmed.', {
        previousState: 'READY_FOR_DISPATCH',
        newState: 'DELIVERED',
      });
      await notify(transaction, order.id, 'DELIVERED', order.customerEmail);
      return { handover, status: 'delivered' };
    }

    if (!order.packaging && input.action !== 'assign_rider' && input.action !== 'reassign_rider') {
      throw new FulfillmentOperationError('Forward this order to packaging before continuing.', 409);
    }

    if (input.action === 'start_packaging') {
      if (actor.role === 'PACKAGING_STAFF'
        && order.packaging?.assignedStaffId !== actorId) {
        throw new FulfillmentOperationError('This packaging assignment is assigned to another staff account.', 403);
      }
      if (order.packaging?.status !== 'ASSIGNED') {
        throw new FulfillmentOperationError('Packaging is not in an assignable state.', 409);
      }
      const packaging = await transaction.orderPackaging.update({
        where: { orderId: order.id },
        data: { status: 'IN_PROGRESS', startedAt: new Date(), issueNote: null },
      });
      await recordEvent(transaction, order.id, 'PACKAGING_IN_PROGRESS', actorId, actor.role, undefined, {
        previousState: 'ASSIGNED',
        newState: 'IN_PROGRESS',
      });
      await notify(transaction, order.id, 'PACKAGING_IN_PROGRESS', order.customerEmail);
      return { packaging };
    }

    if (input.action === 'report_packaging_issue') {
      if (actor.role === 'PACKAGING_STAFF'
        && order.packaging?.assignedStaffId !== actorId) {
        throw new FulfillmentOperationError('This packaging assignment is assigned to another staff account.', 403);
      }
      if (order.packaging?.status !== 'IN_PROGRESS') {
        throw new FulfillmentOperationError('Packaging must be in progress before an issue can be reported.', 409);
      }
      const packaging = await transaction.orderPackaging.update({
        where: { orderId: order.id },
        data: { status: 'ISSUE_REPORTED', issueNote: input.note },
      });
      await recordEvent(transaction, order.id, 'AWAITING_PROCESSING', actorId, actor.role, `Packaging issue reported: ${input.note}`, {
        previousState: 'IN_PROGRESS',
        newState: 'ISSUE_REPORTED',
      });
      await notify(transaction, order.id, 'PACKAGING_ISSUE_REPORTED', order.customerEmail);
      return { packaging };
    }

    if (input.action === 'complete_packaging') {
      if (actor.role === 'PACKAGING_STAFF'
        && order.packaging?.assignedStaffId !== actorId) {
        throw new FulfillmentOperationError('This packaging assignment is assigned to another staff account.', 403);
      }
      if (order.packaging?.status !== 'IN_PROGRESS') {
        throw new FulfillmentOperationError('Packaging must be in progress before it can be completed.', 409);
      }
      const packaging = await transaction.orderPackaging.update({
        where: { orderId: order.id },
        data: { status: 'COMPLETED', completedAt: new Date(), issueNote: null },
      });
      await recordEvent(transaction, order.id, 'READY_FOR_DISPATCH', actorId, actor.role, 'Packaging completed.', {
        previousState: 'IN_PROGRESS',
        newState: 'COMPLETED',
      });
      await notify(transaction, order.id, 'PACKAGING_COMPLETED', order.customerEmail);
      return { packaging };
    }

    if (input.action === 'ready_for_dispatch') {
      if (actor.role === 'PACKAGING_STAFF'
        && order.packaging?.assignedStaffId !== actorId) {
        throw new FulfillmentOperationError('This packaging assignment is assigned to another staff account.', 403);
      }
      if (order.packaging?.status !== 'COMPLETED') {
        throw new FulfillmentOperationError('Packaging must be completed before it is ready for dispatch.', 409);
      }
      const packaging = await transaction.orderPackaging.update({
        where: { orderId: order.id },
        data: { status: 'READY_FOR_DISPATCH', readyAt: new Date() },
      });
      const updated = await transaction.order.updateMany({
        where: { id: order.id, status: 'processing' },
        data: { status: 'ready_for_dispatch' },
      });
      if (updated.count !== 1) {
        throw new FulfillmentOperationError('Order status changed at the same time. Reload and retry.', 409);
      }
      await recordEvent(transaction, order.id, 'READY_FOR_DISPATCH', actorId, actor.role, undefined, {
        previousState: 'COMPLETED',
        newState: 'READY_FOR_DISPATCH',
      });
      await notify(transaction, order.id, 'READY_FOR_DISPATCH', order.customerEmail);
      return { packaging, status: 'ready_for_dispatch' };
    }

    if (input.action === 'assign_rider' || input.action === 'reassign_rider') {
      if (order.status !== 'ready_for_dispatch') {
        throw new FulfillmentOperationError('Only orders ready for dispatch can be assigned to a rider.', 409);
      }
      if (order.deliveryMethod !== 'door_delivery' || order.packaging?.status !== 'READY_FOR_DISPATCH') {
        throw new FulfillmentOperationError('Riders can only be assigned to packaged door-delivery orders.', 409);
      }
      const rider = await transaction.dispatchRider.findUnique({
        where: { id: input.riderId },
        select: {
          id: true,
          active: true,
          userId: true,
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
        },
      });
      const demoUnlinkedRider = actor.role === 'DEMO_ADMIN'
        && isDemoEnvironment()
        && rider?.active
        && !rider.userId
        && !rider.user;
      if (!rider?.active || (!demoUnlinkedRider && (
        !rider.userId
        || rider.user?.role !== 'RIDER'
        || rider.user.disabledAt
        || rider.user.staffSetupRequired
        || !rider.user.mfaEnabledAt
        || !rider.user.emailVerified
        || !rider.user.password
      ))) {
        throw new FulfillmentOperationError('Choose a linked rider account with completed MFA onboarding.', 400);
      }

      const latest = order.dispatchAssignments[0];
      const activeStatuses = ['ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'];
      if (latest && activeStatuses.includes(latest.status) && input.action === 'assign_rider') {
        throw new FulfillmentOperationError('This order is already assigned to a rider.', 409);
      }
      if (input.action === 'reassign_rider' && !latest) {
        throw new FulfillmentOperationError('This order has no existing rider assignment to reassign.', 409);
      }
      if (latest && latest.status !== 'REASSIGNED') {
        const closed = await transaction.dispatchAssignment.updateMany({
          where: { id: latest.id, status: latest.status },
          data: { status: 'REASSIGNED', reassignedFrom: latest.riderId },
        });
        if (closed.count !== 1) {
          throw new FulfillmentOperationError('The assignment changed; reload dispatch and try again.', 409);
        }
      }
      const assignment = await transaction.dispatchAssignment.create({
        data: {
          orderId: order.id,
          riderId: rider.id,
          assignedById: actorId,
          status: 'ASSIGNED',
        },
      });
      await recordEvent(transaction, order.id, 'DISPATCH_ASSIGNED', actorId, actor.role, undefined, {
        assignmentId: assignment.id,
        ...(latest ? { previousAssignmentId: latest.id } : {}),
        previousState: latest?.status ?? order.status,
        newState: 'ASSIGNED',
      });
      await notify(transaction, order.id, 'DISPATCH_ASSIGNED', order.customerEmail);
      return { assignment };
    }

    const assignment = order.dispatchAssignments[0];
    if (!assignment) throw new FulfillmentOperationError('Assign a rider before updating dispatch progress.', 409);

    if (options.expectedAssignmentId && assignment.id !== options.expectedAssignmentId) {
      throw new FulfillmentOperationError('This delivery assignment is no longer current.', 409);
    }
    if (actor.role === 'RIDER' && (
      assignment.rider.userId !== actorId
      || !assignment.rider.active
      || actor.riderProfile?.id !== assignment.rider.id
    )) {
      throw new FulfillmentOperationError('This delivery is assigned to another rider account.', 403);
    }
    if (options.riderId && (
      assignment.rider.id !== options.riderId
      || assignment.rider.userId !== actorId
      || !assignment.rider.active
    )) {
      throw new FulfillmentOperationError('This delivery assignment is no longer available.', 404);
    }

    if (input.action === 'accept_dispatch') {
      if (assignment.status !== 'ASSIGNED') throw new FulfillmentOperationError('This dispatch assignment cannot be accepted.', 409);
      const updated = await transaction.dispatchAssignment.updateMany({
        where: { id: assignment.id, status: 'ASSIGNED' },
        data: { status: 'ACCEPTED', acceptedAt: new Date() },
      });
      if (updated.count !== 1) throw new FulfillmentOperationError('This assignment has already changed.', 409);
      await recordEvent(transaction, order.id, 'DISPATCH_ACCEPTED', actorId, actor.role, undefined, {
        assignmentId: assignment.id,
        previousState: 'ASSIGNED',
        newState: 'ACCEPTED',
        customerVisible: false,
      });
      return { status: 'ACCEPTED' };
    }

    if (input.action === 'collect_dispatch') {
      if (assignment.status !== 'ACCEPTED') {
        throw new FulfillmentOperationError('The rider must accept the assignment before collection.', 409);
      }
      const updated = await transaction.dispatchAssignment.updateMany({
        where: { id: assignment.id, status: 'ACCEPTED' },
        data: { status: 'COLLECTED', collectedAt: new Date(), dispatchAt: new Date() },
      });
      if (updated.count !== 1) throw new FulfillmentOperationError('This assignment has already changed.', 409);
      const orderUpdated = await transaction.order.updateMany({
        where: { id: order.id, status: 'ready_for_dispatch' },
        data: { status: 'shipped', dispatchProvider: 'DEGEMS Dispatch', dispatchReference: assignment.id },
      });
      if (orderUpdated.count !== 1) throw new FulfillmentOperationError('This order is no longer ready for collection.', 409);
      await recordEvent(transaction, order.id, 'DISPATCHED', actorId, actor.role, undefined, {
        assignmentId: assignment.id,
        previousState: 'ACCEPTED',
        newState: 'COLLECTED',
      });
      await notify(transaction, order.id, 'DISPATCHED', order.customerEmail);
      return { status: 'DISPATCHED' };
    }

    if (input.action === 'update_dispatch') {
      const inDelivery = ['COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(assignment.status);
      if (input.status === 'IN_TRANSIT' && assignment.status !== 'COLLECTED') {
        throw new FulfillmentOperationError('The package must be collected before it can be marked in transit.', 409);
      }
      if (input.status === 'OUT_FOR_DELIVERY' && assignment.status !== 'IN_TRANSIT') {
        throw new FulfillmentOperationError('The package must be collected and in transit before out-for-delivery.', 409);
      }
      if ((input.status === 'FAILED' || input.status === 'RESCHEDULED') && !inDelivery) {
        throw new FulfillmentOperationError('The package must be collected before a delivery attempt can be closed.', 409);
      }
      if (input.status === 'RESCHEDULED') {
        const rescheduledAt = input.rescheduledAt ? new Date(input.rescheduledAt) : null;
        if (!rescheduledAt || !Number.isFinite(rescheduledAt.getTime()) || rescheduledAt.getTime() <= Date.now()) {
          throw new FulfillmentOperationError('Choose a future time for the rescheduled delivery.', 400);
        }
      }
      const statusMap = {
        IN_TRANSIT: 'IN_TRANSIT',
        OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
        FAILED: 'FAILED',
        RESCHEDULED: 'RESCHEDULED',
      } as const;
      const dispatchStatus = statusMap[input.status];
      const updated = await transaction.dispatchAssignment.updateMany({
        where: { id: assignment.id, status: assignment.status },
        data: { status: dispatchStatus },
      });
      if (updated.count !== 1) throw new FulfillmentOperationError('This assignment has already changed.', 409);
      if (input.status === 'FAILED' || input.status === 'RESCHEDULED') {
        await transaction.deliveryAttempt.create({
          data: {
            orderId: order.id,
            riderId: assignment.riderId,
            actorId,
            status: input.status,
            note: input.note,
            rescheduledAt: input.rescheduledAt ? new Date(input.rescheduledAt) : null,
          },
        });
      }
      const eventStatus = input.status === 'RESCHEDULED'
        ? 'RESCHEDULED'
        : input.status === 'FAILED'
          ? 'DELIVERY_FAILED'
          : input.status;
      if (input.status === 'FAILED' || input.status === 'RESCHEDULED') {
        const orderUpdated = await transaction.order.updateMany({
          where: { id: order.id, status: 'shipped' },
          data: { status: 'ready_for_dispatch' },
        });
        if (orderUpdated.count !== 1) {
          throw new FulfillmentOperationError('This order is not in an active delivery state.', 409);
        }
      }
      await recordEvent(transaction, order.id, eventStatus, actorId, actor.role, undefined, {
        assignmentId: assignment.id,
        previousState: assignment.status,
        newState: dispatchStatus,
      });
      await notify(
        transaction,
        order.id,
        eventStatus,
        order.customerEmail,
        input.status === 'RESCHEDULED' && input.rescheduledAt
          ? { rescheduledAt: input.rescheduledAt }
          : {},
      );
      return { status: dispatchStatus };
    }

    if (input.action === 'confirm_handover') {
      if (!['COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(assignment.status)) {
        throw new FulfillmentOperationError('The order must be in an active dispatch state before handover.', 409);
      }
      if (order.status !== 'shipped') {
        throw new FulfillmentOperationError('The order must be in an active delivery state before handover.', 409);
      }
      if (await transaction.deliveryHandover.findUnique({ where: { orderId: order.id } })) {
        throw new FulfillmentOperationError('This order has already been handed over.', 409);
      }
      const confirmationCodeHash = input.confirmationCode
        ? createHash('sha256').update(input.confirmationCode.trim()).digest('hex')
        : null;
      const handover = await transaction.deliveryHandover.create({
        data: {
          orderId: order.id,
          actorId,
          recipientName: input.recipientName || null,
          confirmationCodeHash,
          proofReference: input.proofReference || null,
        },
      });
      await transaction.deliveryAttempt.create({
        data: {
          orderId: order.id,
          riderId: assignment.riderId,
          actorId,
          status: 'SUCCESSFUL',
        },
      });
      const updated = await transaction.dispatchAssignment.updateMany({
        where: { id: assignment.id, status: assignment.status },
        data: { status: 'DELIVERED', deliveredAt: new Date() },
      });
      if (updated.count !== 1) throw new FulfillmentOperationError('This assignment has already changed.', 409);
      const orderUpdated = await transaction.order.updateMany({
        where: { id: order.id, status: 'shipped' },
        data: { status: 'delivered' },
      });
      if (orderUpdated.count !== 1) throw new FulfillmentOperationError('This order has already been completed.', 409);
      await recordEvent(transaction, order.id, 'DELIVERED', actorId, actor.role, 'Delivery handover confirmed.', {
        assignmentId: assignment.id,
        previousState: assignment.status,
        newState: 'DELIVERED',
      });
      await notify(transaction, order.id, 'DELIVERED', order.customerEmail);
      return { handover, status: 'delivered' };
    }

    throw new FulfillmentOperationError('Unsupported fulfillment action.', 400);
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2034'].includes(error.code)) {
      throw new FulfillmentOperationError('The dispatch record changed concurrently. Reload and try again.', 409);
    }
    throw error;
  }
}

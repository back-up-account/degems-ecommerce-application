import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Prisma, PrismaClient } from '@prisma/client';

const LEGACY_CUTOVER_AT = new Date('2026-11-18T10:00:00.000Z');
const MAX_DELIVERY_DEADLINE_DAYS = 3;
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const LEGACY_STATUS_EVENTS = new Map([
  ['processing', 'AWAITING_PROCESSING'],
  ['ready_for_dispatch', 'READY_FOR_DISPATCH'],
  ['shipped', 'DISPATCHED'],
  ['delivered', 'DELIVERED'],
]);

export function buildHistoricalReconciliationPlan(order, auditLogs, existingSourceAuditLogIds = new Set()) {
  const historyEvents = auditLogs.flatMap((auditLog) => {
    const toStatus = auditLog.details?.toStatus;
    const status = LEGACY_STATUS_EVENTS.get(toStatus);
    if (!status || existingSourceAuditLogIds.has(auditLog.id)) return [];
    return [{
      sourceAuditLogId: auditLog.id,
      actorId: auditLog.actorId ?? null,
      status,
      createdAt: auditLog.createdAt,
      description: {
        AWAITING_PROCESSING: 'Historical order processing state verified from the audit log.',
        READY_FOR_DISPATCH: 'Historical ready-for-dispatch state verified from the audit log.',
        DISPATCHED: 'Historical dispatch state verified from the audit log.',
        DELIVERED: 'Historical delivery state verified from the audit log.',
      }[status],
    }];
  });

  const result = {
    orderId: order.id,
    status: order.status,
    historyEvents,
    packagingAction: 'none',
    packagingReadyAt: null,
    deadlineAction: 'none',
    paymentAnchorAt: null,
    previousDeadlineAt: order.deliveryDeadlineAt ?? null,
    normalizedDeadlineAt: null,
    requiresManualReview: false,
    reason: 'No packaging reconciliation is required.',
  };
  const activeAssignments = order.dispatchAssignments.filter((assignment) => (
    ['ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(assignment.status)
  ));

  if (!order.createdAt || new Date(order.createdAt) >= LEGACY_CUTOVER_AT) {
    result.requiresManualReview = true;
    result.reason = 'Order is outside the historical reconciliation window.';
    return result;
  }

  if (order.paymentStatus === 'confirmed' && order.status !== 'delivered') {
    const confirmedAt = order.paymentConfirmedAt ? new Date(order.paymentConfirmedAt) : null;
    if (!confirmedAt || !Number.isFinite(confirmedAt.getTime())) {
      result.requiresManualReview = true;
      result.reason = 'Confirmed payment has no valid confirmation time; preserve the order for Admin review.';
      return result;
    }
    const providerPaidAt = order.providerPaidAt ? new Date(order.providerPaidAt) : null;
    const paymentAnchorAt = providerPaidAt
      && Number.isFinite(providerPaidAt.getTime())
      && providerPaidAt <= confirmedAt
      ? providerPaidAt
      : confirmedAt;
    const configuredDays = Math.min(
      order.configuredDeadlineDays ?? MAX_DELIVERY_DEADLINE_DAYS,
      MAX_DELIVERY_DEADLINE_DAYS,
    );
    if (!Number.isInteger(configuredDays) || configuredDays < 1) {
      result.requiresManualReview = true;
      result.reason = 'Delivery deadline settings are invalid; preserve the order for Admin review.';
      return result;
    }
    const maximumDeadlineAt = new Date(paymentAnchorAt.getTime() + configuredDays * DAY_IN_MILLISECONDS);
    result.paymentAnchorAt = paymentAnchorAt;
    result.normalizedDeadlineAt = maximumDeadlineAt;
    if (!order.deliveryDeadlineAt
      || order.deliveryDeadlineAt <= paymentAnchorAt
      || order.deliveryDeadlineAt > maximumDeadlineAt) {
      result.deadlineAction = 'normalize_to_sla_maximum';
    } else {
      result.normalizedDeadlineAt = order.deliveryDeadlineAt;
    }
  }

  if (order.status === 'delivered') {
    if (!order.handover) {
      result.requiresManualReview = true;
      result.reason = 'Delivered historical order has no recorded handover; preserve its terminal state for Admin review.';
    }
    return result;
  }

  if (order.packaging) {
    if (['ready_for_dispatch', 'shipped'].includes(order.status)
      && order.packaging.status !== 'READY_FOR_DISPATCH') {
      result.requiresManualReview = true;
      result.reason = 'Order and packaging states conflict; do not overwrite existing progress.';
    }
    return result;
  }

  if (['confirmed', 'processing'].includes(order.status)) {
    result.reason = 'The current Admin packaging workflow can handle this order without historical repair.';
    return result;
  }

  if (!['ready_for_dispatch', 'shipped'].includes(order.status)) {
    result.requiresManualReview = true;
    result.reason = 'Historical order state is not supported by the reconciliation workflow.';
    return result;
  }

  if (order.paymentStatus !== 'confirmed') {
    result.requiresManualReview = true;
    result.reason = 'Order payment is not confirmed; no packaging state will be reconstructed.';
    return result;
  }
  if (activeAssignments.length > 1) {
    result.requiresManualReview = true;
    result.reason = 'Multiple active dispatch assignments exist; preserve them for Admin review.';
    return result;
  }
  if (order.handover) {
    result.requiresManualReview = true;
    result.reason = 'Order has a handover but is not in a delivered state; preserve it for Admin review.';
    return result;
  }

  if (order.status === 'ready_for_dispatch') {
    const readyEvent = auditLogs
      .filter((auditLog) => auditLog.details?.toStatus === 'ready_for_dispatch')
      .sort((first, second) => new Date(second.createdAt) - new Date(first.createdAt))[0];
    if (!readyEvent && order.dispatchAssignments.length === 0) {
      result.requiresManualReview = true;
      result.reason = 'No legacy ready-state audit or dispatch assignment proves packaging readiness.';
      return result;
    }
    result.packagingAction = 'create_ready_packaging_record';
    result.packagingReadyAt = readyEvent?.createdAt ?? null;
    result.reason = 'Existing ready state is supported by a legacy audit event or dispatch assignment.';
    return result;
  }

  if (order.status === 'shipped' && order.dispatchAssignments.length > 0) {
    result.packagingAction = 'create_ready_packaging_record';
    result.reason = 'Existing dispatch assignment proves the package passed the ready-for-dispatch gate.';
    return result;
  }

  result.requiresManualReview = true;
  result.reason = 'Shipped order has no rider assignment to establish dispatch ownership.';
  return result;
}

export function parseArguments(arguments_) {
  const options = {
    apply: false,
    allowProduction: false,
    help: false,
    orderId: null,
    actorId: null,
    confirmedDatabaseName: null,
  };
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (argument === '--apply') options.apply = true;
    else if (argument === '--dry-run') options.apply = false;
    else if (argument === '--allow-production') options.allowProduction = true;
    else if (argument === '--help') options.help = true;
    else if (['--order-id', '--actor-id', '--confirm-database-name'].includes(argument)) {
      const value = arguments_[index + 1];
      if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value.`);
      if (argument === '--order-id') options.orderId = value;
      if (argument === '--actor-id') options.actorId = value;
      if (argument === '--confirm-database-name') options.confirmedDatabaseName = value;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${argument}`);
    }
  }
  return options;
}

async function loadPlans(database, orderId) {
  const shippingSettings = await database.shippingSettings.findUnique({
    where: { id: 1 },
    select: { deliveryDeadlineDays: true },
  });
  const configuredDeadlineDays = Math.min(
    shippingSettings?.deliveryDeadlineDays ?? MAX_DELIVERY_DEADLINE_DAYS,
    MAX_DELIVERY_DEADLINE_DAYS,
  );
  const orders = await database.order.findMany({
    where: {
      createdAt: { lt: LEGACY_CUTOVER_AT },
      status: { in: ['confirmed', 'processing', 'ready_for_dispatch', 'shipped', 'delivered'] },
      ...(orderId ? { id: orderId } : {}),
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      status: true,
      createdAt: true,
      deliveryMethod: true,
      payment: {
        select: {
          status: true,
          confirmedAt: true,
          attempts: {
            where: {
              provider: 'paystack',
              status: 'verified',
              providerPaidAt: { not: null },
            },
            orderBy: { providerPaidAt: 'desc' },
            take: 10,
            select: { providerPaidAt: true },
          },
        },
      },
      deliveryDeadlineAt: true,
      packaging: { select: { status: true } },
      dispatchAssignments: { select: { id: true, status: true } },
      handover: { select: { orderId: true } },
    },
  });
  if (orderId && orders.length === 0) {
    throw new Error('The requested order was not found in the historical reconciliation window.');
  }
  const orderIds = orders.map((order) => order.id);
  const auditLogs = orderIds.length
    ? await database.auditLog.findMany({
      where: {
        entityType: 'Order',
        entityId: { in: orderIds },
        action: 'order.fulfillment.status_changed',
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, entityId: true, actorId: true, details: true, createdAt: true },
    })
    : [];
  const sourceIds = auditLogs.map((auditLog) => auditLog.id);
  const existingEvents = sourceIds.length
    ? await database.fulfillmentEvent.findMany({
      where: { sourceAuditLogId: { in: sourceIds } },
      select: { sourceAuditLogId: true },
    })
    : [];
  const existingSourceIds = new Set(existingEvents.map((event) => event.sourceAuditLogId));

  return orders.map((order) => {
    const rowAuditLogs = auditLogs.filter((auditLog) => auditLog.entityId === order.id);
    const providerPaidAt = order.payment?.attempts.find((attempt) => (
      attempt.providerPaidAt
      && order.payment?.confirmedAt
      && attempt.providerPaidAt <= order.payment.confirmedAt
    ))?.providerPaidAt ?? null;
    const plan = buildHistoricalReconciliationPlan({
      ...order,
      paymentStatus: order.payment?.status ?? null,
      paymentConfirmedAt: order.payment?.confirmedAt ?? null,
      providerPaidAt,
      configuredDeadlineDays,
    }, rowAuditLogs, existingSourceIds);
    return {
      ...plan,
      createdAt: order.createdAt,
      deliveryMethod: order.deliveryMethod,
      paymentStatus: order.payment?.status ?? null,
      deliveryDeadlineAt: order.deliveryDeadlineAt,
      packagingStatus: order.packaging?.status ?? null,
      dispatchAssignmentCount: order.dispatchAssignments.length,
      activeAssignmentCount: order.dispatchAssignments.filter((assignment) => (
        ['ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(assignment.status)
      )).length,
    };
  });
}

async function applyOrderReconciliation(database, orderId, actorId) {
  return database.$transaction(async (transaction) => {
    const plans = await loadPlans(transaction, orderId);
    const plan = plans[0];
    if (!plan) throw new Error('The requested order could not be loaded for reconciliation.');
    if (plan.requiresManualReview) {
      return {
        orderId,
        packagingCreated: false,
        backfilledEventCount: 0,
        deadlineNormalized: false,
        requiresManualReview: true,
        reason: plan.reason,
      };
    }

    const auditIds = plan.historyEvents.map((event) => event.sourceAuditLogId);
    const historyEvents = plan.historyEvents.map(({ sourceAuditLogId, ...event }) => ({
      ...event,
      orderId,
      sourceAuditLogId,
      customerVisible: true,
    }));
    let packagingCreated = false;
    if (plan.packagingAction === 'create_ready_packaging_record') {
      await transaction.orderPackaging.create({
        data: {
          orderId,
          assignedStaffId: null,
          assignedAt: null,
          status: 'READY_FOR_DISPATCH',
          readyAt: plan.packagingReadyAt,
        },
      });
      packagingCreated = true;
    }
    let deadlineNormalized = false;
    if (plan.deadlineAction === 'normalize_to_sla_maximum') {
      const deadlineUpdate = await transaction.order.updateMany({
        where: { id: orderId, deliveryDeadlineAt: plan.previousDeadlineAt },
        data: { deliveryDeadlineAt: plan.normalizedDeadlineAt },
      });
      if (deadlineUpdate.count !== 1) {
        throw new Error('The order deadline changed during reconciliation; reload and review it.');
      }
      deadlineNormalized = true;
      await transaction.auditLog.create({
        data: {
          actorId,
          action: 'order.delivery_deadline.normalized',
          entityType: 'Order',
          entityId: orderId,
          details: {
            actorRole: 'ADMIN',
            orderId,
            previousDeadlineAt: plan.previousDeadlineAt?.toISOString() ?? null,
            deliveryDeadlineAt: plan.normalizedDeadlineAt.toISOString(),
            paymentAnchorAt: plan.paymentAnchorAt.toISOString(),
            source: 'manual_historical_reconciliation',
          },
        },
      });
    }
    const insertedEvents = historyEvents.length
      ? await transaction.fulfillmentEvent.createMany({ data: historyEvents, skipDuplicates: true })
      : { count: 0 };

    if (packagingCreated || insertedEvents.count > 0) {
      await transaction.auditLog.create({
        data: {
          actorId,
          action: 'order.fulfillment.history_reconciled',
          entityType: 'Order',
          entityId: orderId,
          details: {
            actorRole: 'ADMIN',
            orderId,
            previousOrderState: plan.status,
            newOrderState: plan.status,
            packagingCreated,
            sourceAuditLogIds: auditIds,
            backfilledEventCount: insertedEvents.count,
            deadlineNormalized,
            requiresManualReview: plan.requiresManualReview,
            reason: plan.reason,
          },
        },
      });
    }
    return {
      orderId,
      packagingCreated,
      backfilledEventCount: insertedEvents.count,
      deadlineNormalized,
      requiresManualReview: plan.requiresManualReview,
      reason: plan.reason,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

function getDatabaseIdentity(databaseUrl) {
  const parsed = new URL(databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('DATABASE_URL must reference PostgreSQL.');
  }
  const name = decodeURIComponent(parsed.pathname.slice(1));
  if (!name) throw new Error('DATABASE_URL must include a database name.');
  return { name, host: parsed.hostname };
}

function isLocalHost(host) {
  return ['localhost', '127.0.0.1', '::1'].includes(host);
}

function printReport(plans, databaseName, mode) {
  const summary = plans.reduce((counts, plan) => {
    counts.total += 1;
    if (plan.packagingAction !== 'none') counts.packagingRecordsToCreate += 1;
    if (plan.deadlineAction !== 'none') counts.deadlinesToNormalize += 1;
    counts.eventsToBackfill += plan.historyEvents.length;
    if (plan.requiresManualReview) counts.manualReview += 1;
    return counts;
  }, { total: 0, packagingRecordsToCreate: 0, deadlinesToNormalize: 0, eventsToBackfill: 0, manualReview: 0 });

  console.log(JSON.stringify({
    mode,
    database: databaseName,
    historicalCutoverAt: LEGACY_CUTOVER_AT.toISOString(),
    summary,
    orders: plans.map((plan) => ({
      orderId: plan.orderId,
      status: plan.status,
      createdAt: plan.createdAt.toISOString(),
      deliveryMethod: plan.deliveryMethod,
      paymentStatus: plan.paymentStatus,
      packagingStatus: plan.packagingStatus,
      dispatchAssignmentCount: plan.dispatchAssignmentCount,
      activeAssignmentCount: plan.activeAssignmentCount,
      packagingAction: plan.packagingAction,
      deadlineAction: plan.deadlineAction,
      deliveryDeadlineAt: plan.deliveryDeadlineAt?.toISOString() ?? null,
      normalizedDeadlineAt: plan.normalizedDeadlineAt?.toISOString() ?? null,
      paymentAnchorAt: plan.paymentAnchorAt?.toISOString() ?? null,
      historyEventsToBackfill: plan.historyEvents.length,
      requiresManualReview: plan.requiresManualReview,
      reason: plan.reason,
    })),
  }, null, 2));
}

function printHelp() {
  console.log([
    'Dry-run (default): node scripts/reconcile-fulfillment-history.mjs',
    'Inspect one order: node scripts/reconcile-fulfillment-history.mjs --order-id <uuid>',
    'Apply one reviewed order: node scripts/reconcile-fulfillment-history.mjs --apply --order-id <uuid> --actor-id <admin-uuid> --confirm-database-name <name>',
    'Production writes additionally require --allow-production and separate explicit authorization.',
    'Reports include order IDs and fulfillment state only; customer contact and payment references are omitted.',
  ].join('\n'));
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required; dry-run is read-only.');
  if (options.apply && (!options.orderId || !options.actorId || !options.confirmedDatabaseName)) {
    throw new Error('--apply requires --order-id, --actor-id, and --confirm-database-name.');
  }

  const identity = getDatabaseIdentity(process.env.DATABASE_URL);
  if (options.confirmedDatabaseName && options.confirmedDatabaseName !== identity.name) {
    throw new Error('The confirmed database name does not match DATABASE_URL.');
  }
  const isTestDatabase = /^degems_test_[a-z0-9_]+$/.test(identity.name);
  const isKnownLocalDatabase = isLocalHost(identity.host)
    && ['degems_preview', 'degems_demo'].includes(identity.name);
  const productionTarget = process.env.NODE_ENV === 'production'
    || (!isTestDatabase && !isKnownLocalDatabase && !isLocalHost(identity.host));
  if (options.apply && productionTarget && !options.allowProduction) {
    throw new Error('Production reconciliation is blocked without --allow-production and separate authorization.');
  }

  const database = new PrismaClient();
  try {
    if (options.apply) {
      const actor = await database.user.findUnique({
        where: { id: options.actorId },
        select: { role: true, disabledAt: true, staffSetupRequired: true, mfaEnabledAt: true },
      });
      if (!actor || actor.role !== 'ADMIN' || actor.disabledAt || actor.staffSetupRequired || !actor.mfaEnabledAt) {
        throw new Error('--actor-id must identify an active, MFA-enabled administrator.');
      }
      const result = await applyOrderReconciliation(database, options.orderId, options.actorId);
      console.log(JSON.stringify({ mode: 'apply', database: identity.name, result }, null, 2));
      return;
    }

    const plans = await loadPlans(database, options.orderId);
    printReport(plans, identity.name, 'dry-run');
  } finally {
    await database.$disconnect();
  }
}

const directExecution = process.argv[1]
  && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (directExecution) {
  main().catch((error) => {
    const message = error instanceof Error ? error.message : 'Unexpected reconciliation error.';
    console.error(message.replace(/(?:postgres(?:ql)?:\/\/)[^\s]+/gi, '[database URL redacted]'));
    process.exitCode = 1;
  });
}

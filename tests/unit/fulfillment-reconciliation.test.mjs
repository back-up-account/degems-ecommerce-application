import { describe, expect, it } from 'vitest';
import { buildHistoricalReconciliationPlan } from '../../scripts/reconcile-fulfillment-history.mjs';

const orderId = '00000000-0000-4000-8000-000000000001';
const sourceAuditId = '00000000-0000-4000-8000-000000000002';
const createdAt = new Date('2026-11-17T10:00:00.000Z');
const paymentConfirmedAt = new Date('2026-11-17T11:00:00.000Z');
const readyAudit = {
  id: sourceAuditId,
  actorId: '00000000-0000-4000-8000-000000000003',
  details: { fromStatus: 'processing', toStatus: 'ready_for_dispatch' },
  createdAt: new Date('2026-11-17T15:00:00.000Z'),
};

function historicalOrder(overrides = {}) {
  return {
    id: orderId,
    status: 'ready_for_dispatch',
    createdAt,
    paymentStatus: 'confirmed',
    paymentConfirmedAt,
    deliveryDeadlineAt: new Date('2026-11-19T11:00:00.000Z'),
    deliveryMethod: 'door_delivery',
    packaging: null,
    dispatchAssignments: [],
    handover: null,
    ...overrides,
  };
}

describe('historical fulfillment reconciliation planning', () => {
  it('reconstructs readiness only when a legacy audit event supports it', () => {
    const plan = buildHistoricalReconciliationPlan(historicalOrder(), [readyAudit]);

    expect(plan).toMatchObject({
      packagingAction: 'create_ready_packaging_record',
      packagingReadyAt: readyAudit.createdAt,
      deadlineAction: 'none',
      requiresManualReview: false,
    });
    expect(plan.historyEvents).toMatchObject([{
      sourceAuditLogId: sourceAuditId,
      status: 'READY_FOR_DISPATCH',
      actorId: readyAudit.actorId,
      createdAt: readyAudit.createdAt,
    }]);
  });

  it('does not duplicate a valid existing packaging record or imported event', () => {
    const plan = buildHistoricalReconciliationPlan(
      historicalOrder({ packaging: { status: 'READY_FOR_DISPATCH' } }),
      [readyAudit],
      new Set([sourceAuditId]),
    );

    expect(plan.packagingAction).toBe('none');
    expect(plan.historyEvents).toEqual([]);
    expect(plan.requiresManualReview).toBe(false);
  });

  it('preserves a delivered order and flags missing handover evidence for review', () => {
    const plan = buildHistoricalReconciliationPlan(
      historicalOrder({ status: 'delivered' }),
      [{ ...readyAudit, details: { fromStatus: 'shipped', toStatus: 'delivered' } }],
    );

    expect(plan.packagingAction).toBe('none');
    expect(plan.requiresManualReview).toBe(true);
    expect(plan.historyEvents[0].status).toBe('DELIVERED');
  });

  it('flags unsupported or conflicting historical states without changing them', () => {
    const missingEvidence = buildHistoricalReconciliationPlan(historicalOrder(), []);
    const shippedWithoutRider = buildHistoricalReconciliationPlan(
      historicalOrder({ status: 'shipped' }),
      [{ ...readyAudit, details: { fromStatus: 'ready_for_dispatch', toStatus: 'shipped' } }],
    );
    const conflictingPackaging = buildHistoricalReconciliationPlan(
      historicalOrder({ packaging: { status: 'IN_PROGRESS' } }),
      [readyAudit],
    );

    expect(missingEvidence).toMatchObject({ packagingAction: 'none', requiresManualReview: true });
    expect(shippedWithoutRider).toMatchObject({ packagingAction: 'none', requiresManualReview: true });
    expect(conflictingPackaging).toMatchObject({ packagingAction: 'none', requiresManualReview: true });
  });

  it('does not assign a historical order to an arbitrary rider', () => {
    const plan = buildHistoricalReconciliationPlan(
      historicalOrder({
        dispatchAssignments: [{ id: 'assignment-1', status: 'ASSIGNED' }],
      }),
      [],
    );

    expect(plan.packagingAction).toBe('create_ready_packaging_record');
    expect(plan).not.toHaveProperty('riderId');
  });

  it('uses a verified Paystack paid time and proposes an audited deadline correction only when needed', () => {
    const providerPaidAt = new Date('2026-11-17T12:00:00.000Z');
    const plan = buildHistoricalReconciliationPlan(
      historicalOrder({
        status: 'processing',
        providerPaidAt,
        deliveryDeadlineAt: new Date('2026-11-22T12:00:00.000Z'),
      }),
      [],
    );

    expect(plan).toMatchObject({
      deadlineAction: 'normalize_to_sla_maximum',
      paymentAnchorAt: providerPaidAt,
      normalizedDeadlineAt: new Date('2026-11-20T12:00:00.000Z'),
      requiresManualReview: false,
    });
  });

  it('uses the configured delivery commitment when it is stricter than three days', () => {
    const plan = buildHistoricalReconciliationPlan(
      historicalOrder({
        status: 'processing',
        configuredDeadlineDays: 2,
        deliveryDeadlineAt: new Date('2026-11-17T11:00:00.000Z'),
      }),
      [],
    );

    expect(plan).toMatchObject({
      deadlineAction: 'normalize_to_sla_maximum',
      normalizedDeadlineAt: new Date('2026-11-19T11:00:00.000Z'),
    });
  });

  it('flags missing confirmed-payment timestamps instead of inventing a deadline', () => {
    const plan = buildHistoricalReconciliationPlan(
      historicalOrder({ paymentConfirmedAt: null }),
      [],
    );

    expect(plan).toMatchObject({
      deadlineAction: 'none',
      normalizedDeadlineAt: null,
      requiresManualReview: true,
    });
  });
});

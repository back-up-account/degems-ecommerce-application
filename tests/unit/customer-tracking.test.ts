import { describe, expect, it } from 'vitest';
import {
  customerStageLabel,
  latestCustomerStage,
  mergeDeliveryAttemptTrackingEvents,
} from '@api/lib/customer-tracking';

describe('customer delivery tracking labels', () => {
  it('maps internal fulfillment enums to the required customer-facing stages', () => {
    expect(customerStageLabel('PAYMENT_CONFIRMED')).toBe('Payment confirmed');
    expect(customerStageLabel('AWAITING_PROCESSING')).toBe('Order processing');
    expect(customerStageLabel('PACKAGING_IN_PROGRESS')).toBe('Packaging in progress');
    expect(customerStageLabel('READY_FOR_DISPATCH')).toBe('Ready for dispatch');
    expect(customerStageLabel('DISPATCHED')).toBe('Dispatched');
    expect(customerStageLabel('IN_TRANSIT')).toBe('In transit');
    expect(customerStageLabel('OUT_FOR_DELIVERY')).toBe('Out for delivery');
    expect(customerStageLabel('DELIVERED')).toBe('Delivered');
  });

  it('provides a clear label for rescheduled delivery stages', () => {
    expect(customerStageLabel('RESCHEDULED')).toBe('Delivery rescheduled');
  });

  it('uses the newest event rather than enum order after a failed and retried delivery', () => {
    const progress = latestCustomerStage([
      { status: 'DELIVERED', description: null, createdAt: '2026-11-18T12:00:00.000Z' },
      { status: 'DELIVERY_FAILED', description: null, createdAt: '2026-11-18T13:00:00.000Z' },
    ]);

    expect(progress).toEqual({ index: 4, status: 'DELIVERY_FAILED' });
  });

  it('attaches the safe reschedule appointment to the chronological customer event', () => {
    const tracking = mergeDeliveryAttemptTrackingEvents(
      [
        { status: 'RESCHEDULED', description: 'Delivery rescheduled.', createdAt: '2026-11-18T10:05:00.000Z' },
        { status: 'IN_TRANSIT', description: 'Package is on its way.', createdAt: '2026-11-18T10:10:00.000Z' },
      ],
      [{
        status: 'RESCHEDULED',
        occurredAt: '2026-11-18T10:04:00.000Z',
        rescheduledAt: '2026-11-19T10:00:00.000Z',
      }],
    );

    expect(tracking).toEqual([
      {
        status: 'RESCHEDULED',
        description: 'Delivery rescheduled.',
        createdAt: '2026-11-18T10:04:00.000Z',
        rescheduledAt: '2026-11-19T10:00:00.000Z',
      },
      {
        status: 'IN_TRANSIT',
        description: 'Package is on its way.',
        createdAt: '2026-11-18T10:10:00.000Z',
      },
    ]);
    expect(latestCustomerStage(tracking)).toEqual({ index: 7, status: 'IN_TRANSIT' });
  });

  it('maps rescheduled progress back to ready for dispatch without hiding the timeline status', () => {
    expect(latestCustomerStage([
      { status: 'RESCHEDULED', description: null, createdAt: '2026-11-18T10:00:00.000Z' },
    ])).toEqual({ index: 4, status: 'RESCHEDULED' });
  });
});

import { describe, expect, it } from 'vitest';
import { calculateDoorDeliveryFee, formatDeliveryEstimate } from '@api/lib/delivery';
import { calculateDeliveryCalendarRange, formatDeliveryCalendarRange } from '@api/lib/delivery-estimate';
import { deliveryZoneActionSchema, deliveryZoneInputSchema } from '@api/lib/delivery-zone-validation';
import { shippingSettingsActionSchema } from '@api/lib/shipping-settings-validation';

describe('free shipping rules', () => {
  it('keeps existing zone rates while rules are disabled', () => {
    expect(calculateDoorDeliveryFee(300_000, 6_000_000, {
      freeShippingEnabled: false,
      pickupStationsEnabled: false,
      freeShippingThreshold: 5_000_000,
    })).toBe(300_000);
  });

  describe('delivery estimates', () => {
    it('defaults legacy delivery-area requests to disabled 2-3 business-day estimates', () => {
      expect(deliveryZoneInputSchema.parse({ name: 'Lagos', deliveryFee: 1_500 })).toEqual({
        name: 'Lagos',
        deliveryFee: 150_000,
        estimatedDeliveryEnabled: false,
        estimatedDeliveryMinBusinessDays: 2,
        estimatedDeliveryMaxBusinessDays: 3,
      });
    });

    it('rejects invalid delivery windows and formats singular and ranged estimates', () => {
      expect(deliveryZoneActionSchema.safeParse({
        action: 'update_estimate',
        zoneId: '00000000-0000-4000-8000-000000000001',
        estimatedDeliveryEnabled: true,
        estimatedDeliveryMinBusinessDays: 4,
        estimatedDeliveryMaxBusinessDays: 3,
      }).success).toBe(false);
      expect(deliveryZoneActionSchema.safeParse({
        action: 'update_estimate',
        zoneId: '00000000-0000-4000-8000-000000000001',
        estimatedDeliveryEnabled: true,
        estimatedDeliveryMinBusinessDays: 1,
        estimatedDeliveryMaxBusinessDays: 31,
      }).success).toBe(false);
      expect(formatDeliveryEstimate({ minBusinessDays: 1, maxBusinessDays: 1 })).toBe('1 business day');
      expect(formatDeliveryEstimate({ minBusinessDays: 2, maxBusinessDays: 3 })).toBe('2-3 business days');
    });

    it('calculates calendar dates in Lagos time and skips weekends', () => {
      expect(calculateDeliveryCalendarRange(2, 3, new Date('2026-11-16T12:00:00.000Z'))).toEqual({
        startDate: '2026-11-18',
        endDate: '2026-11-19',
      });
      expect(calculateDeliveryCalendarRange(2, 3, new Date('2026-11-20T12:00:00.000Z'))).toEqual({
        startDate: '2026-11-24',
        endDate: '2026-11-25',
      });
      expect(calculateDeliveryCalendarRange(1, 1, new Date('2026-11-16T23:30:00.000Z'))).toEqual({
        startDate: '2026-11-18',
        endDate: '2026-11-18',
      });
    });

    it('formats a single date or an exact calendar date range', () => {
      expect(formatDeliveryCalendarRange('2026-11-18', '2026-11-18')).toContain('18');
      const range = formatDeliveryCalendarRange('2026-11-18', '2026-11-19');
      expect(range).toContain('18');
      expect(range).toContain('19');
      expect(range).toContain('2026');
    });
  });

  it('applies free delivery at the configured merchandise-subtotal threshold', () => {
    const settings = { freeShippingEnabled: true, pickupStationsEnabled: false, freeShippingThreshold: 5_000_000 };
    expect(calculateDoorDeliveryFee(300_000, 4_999_999, settings)).toBe(300_000);
    expect(calculateDoorDeliveryFee(300_000, 5_000_000, settings)).toBe(0);
    expect(calculateDoorDeliveryFee(300_000, 5_500_000, settings)).toBe(0);
  });

  it('converts an admin-entered whole-naira threshold to kobo', () => {
    expect(shippingSettingsActionSchema.parse({
      action: 'update_settings',
      freeShippingEnabled: true,
      pickupStationsEnabled: false,
      freeShippingThresholdNaira: 50_000,
    })).toEqual({
      action: 'update_settings',
      freeShippingEnabled: true,
      pickupStationsEnabled: false,
      freeShippingThresholdNaira: 5_000_000,
      deliveryDeadlineDays: 3,
    });
  });

  it('rejects negative and fractional thresholds', () => {
    expect(shippingSettingsActionSchema.safeParse({
      action: 'update_settings',
      freeShippingEnabled: true,
      pickupStationsEnabled: false,
      freeShippingThresholdNaira: -1,
    }).success).toBe(false);
    expect(shippingSettingsActionSchema.safeParse({
      action: 'update_settings',
      freeShippingEnabled: true,
      pickupStationsEnabled: false,
      freeShippingThresholdNaira: 50_000.5,
    }).success).toBe(false);
  });

  it('rejects a delivery commitment longer than three days', () => {
    expect(shippingSettingsActionSchema.safeParse({
      action: 'update_settings',
      freeShippingEnabled: true,
      pickupStationsEnabled: false,
      freeShippingThresholdNaira: 50_000,
      deliveryDeadlineDays: 4,
    }).success).toBe(false);
  });
});

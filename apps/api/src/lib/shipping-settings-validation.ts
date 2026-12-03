import { z } from 'zod';
import { MAX_DELIVERY_DEADLINE_DAYS } from '@api/lib/delivery-deadline';

const MAX_DATABASE_INTEGER = 2_147_483_647;
const MAX_THRESHOLD_NAIRA = Math.floor(MAX_DATABASE_INTEGER / 100);
const pickupLocationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  address: z.string().trim().min(5).max(500),
  phone: z.string().trim().min(8).max(32),
  email: z.union([z.string().trim().email().max(254), z.literal('')]).optional()
    .transform((value) => value || null),
  instructions: z.string().trim().max(1000).optional()
    .transform((value) => value || null),
  openingHours: z.string().trim().min(2).max(500),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
}).strict();

export const pickupLocationInputSchema = pickupLocationSchema;

export const shippingSettingsActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update_settings'),
    freeShippingEnabled: z.boolean(),
    pickupStationsEnabled: z.boolean(),
    deliveryDeadlineDays: z.number().int().min(1).max(MAX_DELIVERY_DEADLINE_DAYS).default(3),
    freeShippingThresholdNaira: z.number().int().nonnegative().max(MAX_THRESHOLD_NAIRA)
      .transform((value) => value * 100),
  }).strict(),
  z.object({
    action: z.literal('update_pickup_location'),
    locationId: z.string().uuid(),
  }).merge(pickupLocationSchema),
  z.object({
    action: z.literal('set_pickup_location_status'),
    locationId: z.string().uuid(),
    active: z.boolean(),
  }).strict(),
]);

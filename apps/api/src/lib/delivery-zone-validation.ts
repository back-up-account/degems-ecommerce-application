import { z } from 'zod';

const MAX_DATABASE_INTEGER = 2_147_483_647;
const MAX_DELIVERY_FEE_NAIRA = Math.floor(MAX_DATABASE_INTEGER / 100);
const deliveryFeeNaira = z.number().int().nonnegative().max(MAX_DELIVERY_FEE_NAIRA)
  .transform((value) => value * 100);
const estimateDaysFields = {
  estimatedDeliveryEnabled: z.boolean().default(false),
  estimatedDeliveryMinBusinessDays: z.number().int().min(1).max(30).default(2),
  estimatedDeliveryMaxBusinessDays: z.number().int().min(1).max(30).default(3),
};
export const deliveryZoneInputSchema = z.object({
  name: z.string().trim().min(2).max(100),
  deliveryFee: deliveryFeeNaira,
  ...estimateDaysFields,
}).strict().refine(
  (value) => value.estimatedDeliveryMaxBusinessDays >= value.estimatedDeliveryMinBusinessDays,
  {
    message: 'Maximum delivery days must be at least the minimum.',
    path: ['estimatedDeliveryMaxBusinessDays'],
  },
);

export const deliveryZoneActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('set_status'),
    zoneId: z.string().uuid(),
    active: z.boolean(),
  }).strict(),
  z.object({
    action: z.literal('update_fee'),
    zoneId: z.string().uuid(),
    deliveryFee: deliveryFeeNaira,
  }).strict(),
  z.object({
    action: z.literal('update_estimate'),
    zoneId: z.string().uuid(),
    ...estimateDaysFields,
  }).strict(),
]).superRefine((value, context) => {
  if (value.action === 'update_estimate'
    && value.estimatedDeliveryMaxBusinessDays < value.estimatedDeliveryMinBusinessDays) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Maximum delivery days must be at least the minimum.',
      path: ['estimatedDeliveryMaxBusinessDays'],
    });
  }
});

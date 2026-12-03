import { z } from 'zod';

const targetSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('category'), id: z.string().uuid() }),
  z.object({ type: z.literal('product'), id: z.string().uuid() }),
  z.object({ type: z.literal('variant'), id: z.string().uuid() }),
]);

export const promotionCampaignInputSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).nullable(),
  discountType: z.enum(['PERCENTAGE', 'AMOUNT_OFF']),
  discountValue: z.number().int().positive().max(2_147_483_647),
  startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  endsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  targets: z.array(targetSchema).min(1).max(100),
}).superRefine((input, context) => {
  if (input.startsAt >= input.endsAt) {
    context.addIssue({ code: 'custom', path: ['endsAt'], message: 'End time must be after the start time.' });
  }
  if (input.discountType === 'PERCENTAGE' && input.discountValue >= 10_000) {
    context.addIssue({
      code: 'custom',
      path: ['discountValue'],
      message: 'Percentage discounts must be less than 100%.',
    });
  }
  const targetKeys = input.targets.map((target) => `${target.type}:${target.id}`);
  if (new Set(targetKeys).size !== targetKeys.length) {
    context.addIssue({ code: 'custom', path: ['targets'], message: 'Each campaign target may only be selected once.' });
  }
});

export const promotionCampaignActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update'),
    campaignId: z.string().uuid().optional(),
    campaign: promotionCampaignInputSchema,
  }),
  z.object({
    action: z.enum(['publish', 'pause', 'withdraw']),
    campaignId: z.string().uuid(),
  }),
]);

export type PromotionCampaignInput = z.infer<typeof promotionCampaignInputSchema>;

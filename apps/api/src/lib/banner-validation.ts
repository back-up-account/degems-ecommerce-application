import { z } from 'zod';
import { isHttpsUrl } from '@api/lib/url-validation';

const bannerLink = z.string().trim().min(1).max(2048).refine((value) => (
  value.startsWith('/') && !value.startsWith('//') || isHttpsUrl(value)
), 'Use a safe storefront path or an HTTPS URL.');

export const storefrontBannerInputSchema = z.object({
  headline: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable(),
  type: z.enum(['GREETING', 'FESTIVE', 'PROMOTION', 'NEW_PRODUCT', 'ANNOUNCEMENT']),
  imageUrl: z.string().trim().url().max(2048).refine(isHttpsUrl).nullable(),
  backgroundColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  ctaLabel: z.string().trim().min(1).max(40).nullable(),
  ctaUrl: bannerLink.nullable(),
  placement: z.enum(['HOME_HERO', 'HOME_ANNOUNCEMENT', 'CATALOG_TOP']),
  displayOrder: z.number().int().min(0).max(10_000),
  startsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
  endsAt: z.string().datetime({ offset: true }).transform((value) => new Date(value)),
}).superRefine((input, context) => {
  if (input.startsAt >= input.endsAt) {
    context.addIssue({ code: 'custom', path: ['endsAt'], message: 'End time must be after the start time.' });
  }
  if (Boolean(input.ctaLabel) !== Boolean(input.ctaUrl)) {
    context.addIssue({ code: 'custom', path: ['ctaLabel'], message: 'Provide both a call-to-action label and destination.' });
  }
});

export const storefrontBannerActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('update'),
    bannerId: z.string().uuid().optional(),
    banner: storefrontBannerInputSchema,
  }),
  z.object({
    action: z.enum(['publish', 'pause', 'withdraw']),
    bannerId: z.string().uuid(),
  }),
]);

export type StorefrontBannerInput = z.infer<typeof storefrontBannerInputSchema>;

import { Prisma, type StorefrontBanner } from '@prisma/client';
import { prisma } from '@api/lib/prisma';
import type { StorefrontBannerInput } from '@api/lib/banner-validation';

export class BannerAdminError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'BannerAdminError';
  }
}

export async function listBannerManagementData() {
  return prisma.storefrontBanner.findMany({
    orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    take: 100,
  });
}

export async function listPublishedBanners(
  placement: StorefrontBanner['placement'],
  at = new Date(),
) {
  return prisma.storefrontBanner.findMany({
    where: {
      status: 'PUBLISHED',
      placement,
      startsAt: { lte: at },
      endsAt: { gt: at },
    },
    orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
    take: 6,
    select: {
      id: true,
      headline: true,
      description: true,
      type: true,
      imageUrl: true,
      backgroundColor: true,
      ctaLabel: true,
      ctaUrl: true,
      placement: true,
    },
  });
}

function bannerData(input: StorefrontBannerInput) {
  return {
    headline: input.headline,
    description: input.description || null,
    type: input.type,
    imageUrl: input.imageUrl,
    backgroundColor: input.backgroundColor,
    ctaLabel: input.ctaLabel,
    ctaUrl: input.ctaUrl,
    placement: input.placement,
    displayOrder: input.displayOrder,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
  };
}

export async function saveStorefrontBanner(
  input: StorefrontBannerInput,
  actorId: string,
  bannerId?: string,
) {
  return prisma.$transaction(async (transaction) => {
    const existing = bannerId
      ? await transaction.storefrontBanner.findUnique({
        where: { id: bannerId },
        select: { id: true, headline: true, status: true },
      })
      : null;
    if (bannerId && !existing) throw new BannerAdminError('Banner not found.', 404);
    if (existing && existing.status !== 'DRAFT' && existing.status !== 'PAUSED') {
      throw new BannerAdminError('Only draft or paused banners can be edited. Pause a banner before changing its details.', 409);
    }

    const banner = existing
      ? await transaction.storefrontBanner.update({
        where: { id: existing.id },
        data: bannerData(input),
      })
      : await transaction.storefrontBanner.create({
        data: bannerData(input),
      });

    await transaction.auditLog.create({
      data: {
        actorId,
        action: existing ? 'banner.updated' : 'banner.created',
        entityType: 'StorefrontBanner',
        entityId: banner.id,
        details: {
          headline: banner.headline,
          placement: banner.placement,
          status: banner.status,
          startsAt: banner.startsAt.toISOString(),
          endsAt: banner.endsAt.toISOString(),
        },
      },
    });
    return banner;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function changeStorefrontBannerStatus(
  bannerId: string,
  action: 'publish' | 'pause' | 'withdraw',
  actorId: string,
) {
  return prisma.$transaction(async (transaction) => {
    const banner = await transaction.storefrontBanner.findUnique({ where: { id: bannerId } });
    if (!banner) throw new BannerAdminError('Banner not found.', 404);
    if (action === 'publish') {
      if (banner.status === 'WITHDRAWN') {
        throw new BannerAdminError('Withdrawn banners cannot be republished. Create a new draft instead.', 409);
      }
      if (banner.endsAt <= new Date()) {
        throw new BannerAdminError('An expired banner cannot be published.', 409);
      }
    } else if (action === 'pause' && banner.status !== 'PUBLISHED') {
      throw new BannerAdminError('Only published banners can be paused.', 409);
    } else if (action === 'withdraw' && banner.status === 'WITHDRAWN') {
      throw new BannerAdminError('This banner has already been withdrawn.', 409);
    }

    const nextStatus: StorefrontBanner['status'] = action === 'publish'
      ? 'PUBLISHED'
      : action === 'pause'
        ? 'PAUSED'
        : 'WITHDRAWN';
    const updated = await transaction.storefrontBanner.update({
      where: { id: banner.id },
      data: { status: nextStatus },
    });
    await transaction.auditLog.create({
      data: {
        actorId,
        action: `banner.${action === 'publish' ? 'published' : action === 'pause' ? 'paused' : 'withdrawn'}`,
        entityType: 'StorefrontBanner',
        entityId: banner.id,
        details: { headline: banner.headline, previousStatus: banner.status, status: nextStatus },
      },
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { BannerAdminError, changeStorefrontBannerStatus, listBannerManagementData, saveStorefrontBanner } from '@api/lib/banner-admin';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { storefrontBannerActionSchema, storefrontBannerInputSchema } from '@api/lib/banner-validation';

async function getBanners() {
  const authorization = await authorizeAdminPermission('banners.manage');
  if ('response' in authorization) return authorization.response;
  return NextResponse.json({ banners: await listBannerManagementData() }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' },
  });
}

async function postBanner(request: Request) {
  const authorization = await authorizeAdminPermission('banners.manage');
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = storefrontBannerInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Check the banner details and schedule.' }, { status: 400 });
  }
  try {
    const banner = await saveStorefrontBanner(parsed.data, authorization.userId);
    return NextResponse.json({ banner }, { status: 201 });
  } catch (error) {
    return bannerErrorResponse(error);
  }
}

async function patchBanner(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = storefrontBannerActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Choose a valid banner action and provide its required details.' }, { status: 400 });
  }
  try {
    if (parsed.data.action === 'update') {
      const authorization = await authorizeAdminPermission('banners.manage');
      if ('response' in authorization) return authorization.response;
      const banner = await saveStorefrontBanner(parsed.data.banner, authorization.userId, parsed.data.bannerId);
      return NextResponse.json({ banner });
    }

    const authorization = await authorizeAdminPermission('banners.publish');
    if ('response' in authorization) return authorization.response;
    const banner = await changeStorefrontBannerStatus(
      parsed.data.bannerId,
      parsed.data.action,
      authorization.userId,
    );
    return NextResponse.json({ banner });
  } catch (error) {
    return bannerErrorResponse(error);
  }
}

function bannerErrorResponse(error: unknown) {
  if (error instanceof BannerAdminError) {
    return NextResponse.json({ message: error.message }, { status: error.status });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
    return NextResponse.json({ message: 'Banner data changed at the same time. Reload and try again.' }, { status: 409 });
  }
  throw error;
}

export const GET = instrumentHttpHandler('/api/admin/banners', 'GET', getBanners);
export const POST = instrumentHttpHandler('/api/admin/banners', 'POST', postBanner);
export const PATCH = instrumentHttpHandler('/api/admin/banners', 'PATCH', patchBanner);

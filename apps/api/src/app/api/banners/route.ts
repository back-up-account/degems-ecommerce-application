import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { listPublishedBanners } from '@api/lib/banner-admin';
import { instrumentHttpHandler } from '@api/lib/http-metrics';

const placements = ['HOME_HERO', 'HOME_ANNOUNCEMENT', 'CATALOG_TOP'] as const;

async function getBanners(request: Request) {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ message: 'Storefront content is not configured.' }, { status: 503 });
  }
  const placement = new URL(request.url).searchParams.get('placement');
  if (!placement || !placements.includes(placement as (typeof placements)[number])) {
    return NextResponse.json({ message: 'Choose a valid banner placement.' }, { status: 400 });
  }
  try {
    const banners = await listPublishedBanners(placement as (typeof placements)[number]);
    return NextResponse.json({ banners }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError
      && (error.code === 'P2021' || error.code === 'P2022')) {
      return NextResponse.json(
        { message: 'Storefront banners are not configured until their migration is applied.' },
        { status: 503 },
      );
    }
    if (error instanceof Prisma.PrismaClientInitializationError) {
      return NextResponse.json(
        { message: 'Storefront banner data is temporarily unavailable.' },
        { status: 503 },
      );
    }
    throw error;
  }
}

export const GET = instrumentHttpHandler('/api/banners', 'GET', getBanners);

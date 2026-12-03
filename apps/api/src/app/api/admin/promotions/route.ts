import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import {
  changePromotionStatus,
  listPromotionManagementData,
  PromotionAdminError,
  savePromotionCampaign,
} from '@api/lib/promotion-admin';
import { promotionCampaignActionSchema, promotionCampaignInputSchema } from '@api/lib/promotion-validation';

async function getPromotions() {
  const authorization = await authorizeAdminPermission('campaigns.manage');
  if ('response' in authorization) return authorization.response;
  return NextResponse.json(await listPromotionManagementData(), {
    headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' },
  });
}

async function postPromotion(request: Request) {
  const authorization = await authorizeAdminPermission('campaigns.manage');
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = promotionCampaignInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Check the campaign details and targets.', errors: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  try {
    const campaign = await savePromotionCampaign(parsed.data, authorization.userId);
    return NextResponse.json({ campaign }, { status: 201 });
  } catch (error) {
    return promotionErrorResponse(error);
  }
}

async function patchPromotion(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const parsed = promotionCampaignActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Choose a valid campaign action and provide its required details.' }, { status: 400 });
  }

  try {
    if (parsed.data.action === 'update') {
      const authorization = await authorizeAdminPermission('campaigns.manage');
      if ('response' in authorization) return authorization.response;
      const campaign = await savePromotionCampaign(
        parsed.data.campaign,
        authorization.userId,
        parsed.data.campaignId,
      );
      return NextResponse.json({ campaign });
    }

    const authorization = await authorizeAdminPermission('campaigns.publish');
    if ('response' in authorization) return authorization.response;
    const campaign = await changePromotionStatus(
      parsed.data.campaignId,
      parsed.data.action,
      authorization.userId,
    );
    return NextResponse.json({ campaign });
  } catch (error) {
    return promotionErrorResponse(error);
  }
}

function promotionErrorResponse(error: unknown) {
  if (error instanceof PromotionAdminError) {
    return NextResponse.json({ message: error.message }, { status: error.status });
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === 'P2002') {
      return NextResponse.json({ message: 'A duplicate campaign target was submitted.' }, { status: 409 });
    }
    if (error.code === 'P2034') {
      return NextResponse.json({ message: 'Campaign data changed at the same time. Reload and try again.' }, { status: 409 });
    }
  }
  throw error;
}

export const GET = instrumentHttpHandler('/api/admin/promotions', 'GET', getPromotions);
export const POST = instrumentHttpHandler('/api/admin/promotions', 'POST', postPromotion);
export const PATCH = instrumentHttpHandler('/api/admin/promotions', 'PATCH', patchPromotion);

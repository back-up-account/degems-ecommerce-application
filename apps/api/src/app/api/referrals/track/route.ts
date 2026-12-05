import { NextResponse } from 'next/server';
import { z } from 'zod';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { publicApiThrottle } from '@api/lib/public-api-throttle';
import { prisma } from '@api/lib/prisma';

const schema = z.object({ code: z.string().trim().regex(/^[A-Za-z0-9_-]{4,32}$/) }).strict();

async function postReferral(request: Request) {
  const throttled = await publicApiThrottle(request, 'referral-track', 10, 15 * 60 * 1000);
  if (throttled) return throttled;
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ tracked: true }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ tracked: true }, { headers: { 'Cache-Control': 'no-store' } });
  const code = await prisma.referralCode.findFirst({ where: { code: parsed.data.code, active: true }, select: { id: true } });
  if (!code) return NextResponse.json({ tracked: true }, { headers: { 'Cache-Control': 'no-store' } });
  await prisma.referral.create({ data: { codeId: code.id } });
  return NextResponse.json({ tracked: true }, { headers: { 'Cache-Control': 'no-store' } });
}

export const POST = instrumentHttpHandler('/api/referrals/track', 'POST', postReferral);

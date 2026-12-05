import { NextResponse } from 'next/server';
import { z } from 'zod';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { publicApiThrottle } from '@api/lib/public-api-throttle';
import { prisma } from '@api/lib/prisma';

const newsletterSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  consent: z.literal(true),
}).strict();

async function postNewsletter(request: Request) {
  const throttled = await publicApiThrottle(request, 'newsletter', 5, 15 * 60 * 1000);
  if (throttled) return throttled;
  if (Number(request.headers.get('content-length') ?? 0) > 2048) {
    return NextResponse.json({ message: 'Check the email details.' }, { status: 400, headers: { 'Cache-Control': 'private, no-store' } });
  }
  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = newsletterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Enter a valid email and confirm consent.' }, { status: 400 });
  }
  await prisma.newsletterSubscriber.upsert({
    where: { email: parsed.data.email },
    create: { email: parsed.data.email, consent: true, consentAt: new Date(), status: 'SUBSCRIBED', subscribedAt: new Date() },
    update: { consent: true, consentAt: new Date(), status: 'SUBSCRIBED', subscribedAt: new Date(), unsubscribedAt: null },
  });
  return NextResponse.json({
    message: 'You are subscribed.',
  }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}

export const POST = instrumentHttpHandler('/api/newsletter', 'POST', postNewsletter);

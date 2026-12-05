import { NextResponse } from 'next/server';
import { consumePublicRateLimit } from '@api/lib/platform-providers';

export async function publicApiThrottle(
  request: Request,
  scope: string,
  limit: number,
  windowMs: number,
) {
  const result = await consumePublicRateLimit(request, scope, limit, windowMs);
  if (result.allowed) return null;
  return NextResponse.json(
    { message: 'Too many requests. Try again later.' },
    {
      status: 429,
      headers: {
        'Cache-Control': 'no-store',
        'Retry-After': String(Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000))),
      },
    },
  );
}

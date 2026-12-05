import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

async function getProfile() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in to view your profile.' }, { status: 401 });
  if (session.user.role !== 'CUSTOMER') return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });
  const profile = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  if (!profile) return NextResponse.json({ message: 'Customer profile not found.' }, { status: 404 });
  return NextResponse.json({ profile }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function patchProfile(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in to update your profile.' }, { status: 401 });
  if (session.user.role !== 'CUSTOMER') return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = z.object({ name: z.string().trim().min(2).max(120) }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Enter a valid full name.' }, { status: 400 });
  const profile = await prisma.user.update({
    where: { id: session.user.id },
    data: { name: parsed.data.name },
    select: { id: true, name: true, email: true, createdAt: true },
  });
  return NextResponse.json({ profile }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export const GET = instrumentHttpHandler('/api/account/profile', 'GET', getProfile);
export const PATCH = instrumentHttpHandler('/api/account/profile', 'PATCH', patchProfile);

import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

const addressSchema = z.object({
  label: z.string().trim().min(1).max(40),
  recipient: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(8).max(24)
    .transform((value) => value.replace(/[()\s-]/g, ''))
    .refine((value) => /^(?:0[789]\d{9}|\+?234[789]\d{9})$/.test(value), 'Enter a valid Nigerian mobile number.')
    .transform((value) => (value.startsWith('0') ? `+234${value.slice(1)}` : value.startsWith('+') ? value : `+${value}`)),
  address: z.string().trim().min(5).max(500),
  city: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(80),
  isDefaultShipping: z.boolean().optional().default(false),
  isDefaultBilling: z.boolean().optional().default(false),
}).strict();

async function getAddresses() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  const addresses = await prisma.customerAddress.findMany({
    where: { userId: session.user.id },
    orderBy: [{ isDefaultShipping: 'desc' }, { isDefaultBilling: 'desc' }, { createdAt: 'desc' }],
  });
  return NextResponse.json({ addresses }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function postAddress(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  const body = await readBody(request);
  if (body instanceof NextResponse) return body;
  const parsed = addressSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Check the address details.' , errors: parsed.error.flatten().fieldErrors }, { status: 400 });

  const address = await prisma.$transaction(async (transaction) => {
    if (parsed.data.isDefaultShipping) {
      await transaction.customerAddress.updateMany({
        where: { userId: session.user.id, isDefaultShipping: true },
        data: { isDefaultShipping: false },
      });
    }
    if (parsed.data.isDefaultBilling) {
      await transaction.customerAddress.updateMany({
        where: { userId: session.user.id, isDefaultBilling: true },
        data: { isDefaultBilling: false },
      });
    }
    const count = await transaction.customerAddress.count({ where: { userId: session.user.id } });
    return transaction.customerAddress.create({
      data: {
        ...parsed.data,
        isDefaultShipping: parsed.data.isDefaultShipping || count === 0,
        isDefaultBilling: parsed.data.isDefaultBilling || count === 0,
        userId: session.user.id,
      },
    });
  });
  return NextResponse.json({ address }, { status: 201 });
}

async function patchAddress(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  const body = await readBody(request);
  if (body instanceof NextResponse) return body;
  const envelope = z.object({ id: z.string().uuid(), address: addressSchema }).strict().safeParse(body);
  if (!envelope.success) return NextResponse.json({ message: 'Choose a saved address and provide valid address details.' }, { status: 400 });

  const existing = await prisma.customerAddress.findFirst({
    where: { id: envelope.data.id, userId: session.user.id },
    select: { id: true },
  });
  if (!existing) return NextResponse.json({ message: 'Saved address not found.' }, { status: 404 });

  const address = await prisma.$transaction(async (transaction) => {
    if (envelope.data.address.isDefaultShipping) {
      await transaction.customerAddress.updateMany({
        where: { userId: session.user.id, isDefaultShipping: true, id: { not: existing.id } },
        data: { isDefaultShipping: false },
      });
    }
    if (envelope.data.address.isDefaultBilling) {
      await transaction.customerAddress.updateMany({
        where: { userId: session.user.id, isDefaultBilling: true, id: { not: existing.id } },
        data: { isDefaultBilling: false },
      });
    }
    return transaction.customerAddress.update({
      where: { id: existing.id },
      data: envelope.data.address,
    });
  });
  return NextResponse.json({ address });
}

async function deleteAddress(request: Request) {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return unauthenticated();
  if (session.user.role !== 'CUSTOMER') return forbidden();
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ message: 'Choose a valid saved address.' }, { status: 400 });
  }
  const removed = await prisma.$transaction(async (transaction) => {
    const address = await transaction.customerAddress.findFirst({
      where: { id, userId: session.user.id },
    });
    if (!address) return false;
    await transaction.customerAddress.delete({ where: { id } });
    if (address.isDefaultShipping) {
      const next = await transaction.customerAddress.findFirst({ where: { userId: session.user.id }, orderBy: { createdAt: 'asc' } });
      if (next) await transaction.customerAddress.update({ where: { id: next.id }, data: { isDefaultShipping: true } });
    }
    if (address.isDefaultBilling) {
      const next = await transaction.customerAddress.findFirst({ where: { userId: session.user.id }, orderBy: { createdAt: 'asc' } });
      if (next) await transaction.customerAddress.update({ where: { id: next.id }, data: { isDefaultBilling: true } });
    }
    return true;
  });
  return removed
    ? NextResponse.json({ deleted: true })
    : NextResponse.json({ message: 'Saved address not found.' }, { status: 404 });
}

async function readBody(request: Request) {
  try {
    return await request.json() as unknown;
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
}

function unauthenticated() {
  return NextResponse.json({ message: 'Sign in to manage saved addresses.' }, { status: 401 });
}

function forbidden() {
  return NextResponse.json({ message: 'Customer access is required.' }, { status: 403 });
}

export const GET = instrumentHttpHandler('/api/account/addresses', 'GET', getAddresses);
export const POST = instrumentHttpHandler('/api/account/addresses', 'POST', postAddress);
export const PATCH = instrumentHttpHandler('/api/account/addresses', 'PATCH', patchAddress);
export const DELETE = instrumentHttpHandler('/api/account/addresses', 'DELETE', deleteAddress);

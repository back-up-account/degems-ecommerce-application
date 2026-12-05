import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

async function getReturns() {
  const authorization = await authorizeAdminPermission('payments.refund');
  if ('response' in authorization) return authorization.response;
  const returnRequests = await prisma.returnRequest.findMany({
    include: {
      customer: { select: { id: true, name: true, email: true } },
      order: { select: { id: true, status: true, total: true, payment: { select: { status: true, method: true } } } },
      items: true,
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return NextResponse.json({ returnRequests }, { headers: { 'Cache-Control': 'private, no-store' } });
}

async function patchReturn(request: Request) {
  const authorization = await authorizeAdminPermission('payments.refund');
  if ('response' in authorization) return authorization.response;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = z.object({
    returnRequestId: z.string().uuid(),
    decision: z.enum(['APPROVE', 'REJECT']),
    note: z.string().trim().max(1000).optional(),
  }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Choose a return request and a valid decision.' }, { status: 400 });
  const session = await getServerSession(authConfig);
  if (!session?.user.id) return NextResponse.json({ message: 'Sign in is required.' }, { status: 401 });

  const updated = await prisma.$transaction(async (transaction) => {
    const requestRecord = await transaction.returnRequest.findUnique({
      where: { id: parsed.data.returnRequestId },
      select: { id: true, status: true, orderId: true },
    });
    if (!requestRecord) return { error: 'NOT_FOUND' as const };
    if (requestRecord.status !== 'PENDING') return { error: 'CONFLICT' as const };
    const nextStatus = parsed.data.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const changed = await transaction.returnRequest.updateMany({
      where: { id: requestRecord.id, status: 'PENDING' },
      data: {
        status: nextStatus,
        decisionNote: parsed.data.note,
        decidedById: session.user.id,
        decidedAt: new Date(),
      },
    });
    if (changed.count !== 1) return { error: 'CONFLICT' as const };
    await transaction.auditLog.create({
      data: {
        actorId: session.user.id,
        action: parsed.data.decision === 'APPROVE' ? 'return.approved' : 'return.rejected',
        entityType: 'ReturnRequest',
        entityId: requestRecord.id,
        details: { orderId: requestRecord.orderId, note: parsed.data.note ?? null },
      },
    });
    return { status: nextStatus };
  }, { isolationLevel: 'Serializable' });

  if ('error' in updated) {
    return updated.error === 'NOT_FOUND'
      ? NextResponse.json({ message: 'Return request not found.' }, { status: 404 })
      : NextResponse.json({ message: 'Return request was already reviewed. Reload and try again.' }, { status: 409 });
  }
  return NextResponse.json({ status: updated.status });
}

export const GET = instrumentHttpHandler('/api/admin/returns', 'GET', getReturns);
export const PATCH = instrumentHttpHandler('/api/admin/returns', 'PATCH', patchReturn);

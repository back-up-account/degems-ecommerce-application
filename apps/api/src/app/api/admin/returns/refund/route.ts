import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { PaymentRequestError } from '@api/lib/payment-settlement';
import { createPaystackRefund, PaystackRequestError } from '@api/lib/paystack';
import { prisma } from '@api/lib/prisma';
import { calculateReturnRefundAmount, restockReturnedItems } from '@api/lib/return-refund-allocation';

async function postReturnRefund(request: Request) {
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
  }).strict().safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: 'Choose an approved return and valid refund amount.' }, { status: 400 });

  const returnRequest = await prisma.returnRequest.findFirst({
    where: { id: parsed.data.returnRequestId, status: 'APPROVED' },
    include: { items: true, order: { include: { items: true, payment: true } } },
  });
  if (!returnRequest) {
    return NextResponse.json({ message: 'An approved return with a payment record is required.' }, { status: 404 });
  }
  const orderPayment = returnRequest.order.payment;
  if (!orderPayment) {
    return NextResponse.json({ message: 'An approved return with a payment record is required.' }, { status: 404 });
  }
  const { order } = returnRequest;
  if (order.status !== 'delivered') {
    return NextResponse.json({ message: 'Only delivered orders can be refunded through a return.' }, { status: 409 });
  }
  if (orderPayment.method === 'paystack') {
    try {
      const result = await createPaystackRefund(order.id, undefined, authorization.userId, returnRequest.id);
      return NextResponse.json(result);
    } catch (error) {
      if (error instanceof PaymentRequestError || error instanceof PaystackRequestError) {
        return NextResponse.json({ message: error.message }, { status: error.status });
      }
      throw error;
    }
  }
  if (orderPayment.method !== 'bank_transfer') {
    return NextResponse.json({ message: 'This payment method cannot be refunded through this workflow.' }, { status: 409 });
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const requestState = await transaction.returnRequest.findUnique({
        where: { id: returnRequest.id },
        select: { status: true, orderId: true },
      });
      if (requestState?.status !== 'APPROVED' || requestState.orderId !== order.id) {
        throw new ReturnRefundConflictError();
      }
      const payment = await transaction.payment.findUnique({ where: { id: orderPayment.id } });
      if (!payment || !['confirmed', 'partially_refunded'].includes(payment.status)) {
        throw new ReturnRefundConflictError();
      }
      const previousRefunds = await transaction.paymentRefund.findMany({
        where: { paymentId: payment.id },
        include: { returnRequest: { include: { items: true } } },
      });
      if (previousRefunds.some((refund) => ['initializing', 'pending', 'processing', 'verification_required'].includes(refund.status))) {
        throw new ReturnRefundConflictError();
      }
      const coupon = order.couponCode
        ? await transaction.coupon.findUnique({ where: { code: order.couponCode }, select: { discountType: true } })
        : null;
      const amount = calculateReturnRefundAmount(
        order.items,
        returnRequest.items,
        previousRefunds
          .filter((refund) => refund.status === 'processed')
          .flatMap((refund) => refund.returnRequest?.items ?? []),
        order.couponDiscount,
        coupon?.discountType === 'FREE_SHIPPING',
      );
      const completedAmount = previousRefunds
        .filter((refund) => refund.status === 'processed')
        .reduce((sum, refund) => sum + refund.amount, 0);
      if (amount > payment.amount - completedAmount) throw new ReturnRefundConflictError();
      const reference = `DG-RET-${randomBytes(12).toString('hex').toUpperCase()}`;
      await transaction.paymentRefund.create({
        data: {
          paymentId: payment.id,
          returnRequestId: returnRequest.id,
          initiatedById: authorization.userId,
          provider: 'bank_transfer',
          reference,
          amount,
          currency: 'NGN',
          status: 'processed',
          completedAt: new Date(),
        },
      });
      const status = completedAmount + amount >= payment.amount ? 'refunded' : 'partially_refunded';
      await transaction.payment.update({
        where: { id: payment.id },
        data: {
          status,
          ...(status === 'refunded' ? { refundReference: reference, refundedAt: new Date(), refundedById: authorization.userId } : {}),
        },
      });
      const markedRefunded = await transaction.returnRequest.updateMany({
        where: { id: returnRequest.id, status: 'APPROVED' },
        data: { status: 'REFUNDED', decidedAt: new Date() },
      });
      if (markedRefunded.count !== 1) throw new ReturnRefundConflictError();
      const inventory = await restockReturnedItems(transaction, order.items, returnRequest.items);
      await transaction.auditLog.create({
        data: {
          actorId: authorization.userId,
          action: 'return.refunded',
          entityType: 'ReturnRequest',
          entityId: returnRequest.id,
          details: {
            orderId: order.id,
            paymentId: payment.id,
            reference,
            amountKobo: amount,
            restockedQuantity: inventory.restockedQuantity,
            unstockableQuantity: inventory.unstockableQuantity,
          },
        },
      });
      await transaction.paymentReconciliationLog.create({
        data: {
          orderId: order.id,
          paymentId: payment.id,
          actorId: authorization.userId,
          action: 'return.refund.recorded',
          result: status,
          details: {
            returnRequestId: returnRequest.id,
            reference,
            amountKobo: amount,
            restockedQuantity: inventory.restockedQuantity,
            unstockableQuantity: inventory.unstockableQuantity,
          },
        },
      });
      return { status, reference, amountKobo: amount };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof RangeError) {
      return NextResponse.json({ message: 'The return quantity or refund allocation is no longer valid.' }, { status: 409 });
    }
    if (error instanceof ReturnRefundConflictError
      || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034')) {
      return NextResponse.json({ message: 'Refund state changed or is unresolved. Reload and review payment activity.' }, { status: 409 });
    }
    throw error;
  }
}

class ReturnRefundConflictError extends Error {}

export const POST = instrumentHttpHandler('/api/admin/returns/refund', 'POST', postReturnRefund);

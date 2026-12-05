import type { Prisma } from '@prisma/client';

export type RefundableOrderItem = {
  id: string;
  quantity: number;
  unitPrice: number;
  productId?: string | null;
  variantId?: string | null;
  variantName?: string | null;
};

export type ReturnItemQuantity = {
  orderItemId: string;
  quantity: number;
};

export function calculateReturnRefundAmount(
  orderItems: RefundableOrderItem[],
  returnItems: ReturnItemQuantity[],
  previouslyRefundedItems: ReturnItemQuantity[],
  couponDiscount: number,
  freeShippingCoupon = false,
) {
  const quantities = new Map(orderItems.map((item) => [item.id, item.quantity]));
  const grossTotal = orderItems.reduce((sum, item) => sum + BigInt(item.quantity) * BigInt(item.unitPrice), BigInt(0));
  if (grossTotal <= BigInt(0)) throw new RangeError('Order items have no refundable value.');

  const grossFor = (items: ReturnItemQuantity[]) => {
    const requested = new Map<string, number>();
    for (const item of items) {
      requested.set(item.orderItemId, (requested.get(item.orderItemId) ?? 0) + item.quantity);
    }
    let gross = BigInt(0);
    for (const [orderItemId, quantity] of requested) {
      const purchasedQuantity = quantities.get(orderItemId);
      const orderItem = orderItems.find((line) => line.id === orderItemId);
      if (!purchasedQuantity || !orderItem || !Number.isSafeInteger(quantity) || quantity <= 0
        || quantity > purchasedQuantity) {
        throw new RangeError('Return quantities do not match purchased items.');
      }
      gross += BigInt(quantity) * BigInt(orderItem.unitPrice);
    }
    return gross;
  };

  const previousGross = grossFor(previouslyRefundedItems);
  const requestedGross = grossFor(returnItems);
  const cumulativeQuantities = new Map<string, number>();
  for (const item of [...previouslyRefundedItems, ...returnItems]) {
    cumulativeQuantities.set(
      item.orderItemId,
      (cumulativeQuantities.get(item.orderItemId) ?? 0) + item.quantity,
    );
  }
  if ([...cumulativeQuantities].some(([orderItemId, quantity]) => quantity > (quantities.get(orderItemId) ?? 0))) {
    throw new RangeError('Refunded quantities exceed purchased items.');
  }
  if (previousGross + requestedGross > grossTotal) {
    throw new RangeError('Refunded quantities exceed purchased items.');
  }

  const discount = freeShippingCoupon
    ? BigInt(0)
    : BigInt(Math.max(0, Math.min(couponDiscount, Number(grossTotal))));
  const allocatedDiscount = (gross: bigint) => grossTotal === BigInt(0) ? BigInt(0) : (discount * gross) / grossTotal;
  const amount = requestedGross - (allocatedDiscount(previousGross + requestedGross) - allocatedDiscount(previousGross));
  if (amount <= BigInt(0) || amount > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('The return has no valid refundable item value.');
  }
  return Number(amount);
}

export async function restockReturnedItems(
  transaction: Prisma.TransactionClient,
  orderItems: RefundableOrderItem[],
  returnItems: ReturnItemQuantity[],
) {
  let restockedQuantity = 0;
  let unstockableQuantity = 0;

  for (const returned of returnItems) {
    const orderItem = orderItems.find((item) => item.id === returned.orderItemId);
    if (!orderItem) throw new RangeError('Return item does not match an order item.');
    let updated = { count: 0 };
    if (orderItem.variantId && orderItem.productId) {
      updated = await transaction.productVariant.updateMany({
        where: { id: orderItem.variantId, productId: orderItem.productId },
        data: { stock: { increment: returned.quantity } },
      });
    } else if (orderItem.productId && !orderItem.variantName) {
      updated = await transaction.product.updateMany({
        where: { id: orderItem.productId },
        data: { stock: { increment: returned.quantity } },
      });
    }
    if (updated.count === 1) restockedQuantity += returned.quantity;
    else unstockableQuantity += returned.quantity;
  }

  return { restockedQuantity, unstockableQuantity };
}


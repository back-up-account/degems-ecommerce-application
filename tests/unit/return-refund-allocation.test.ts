import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { calculateReturnRefundAmount, restockReturnedItems } from '@api/lib/return-refund-allocation';

describe('return refund allocation', () => {
  const items = [
    { id: 'item-a', quantity: 2, unitPrice: 1_000 },
    { id: 'item-b', quantity: 1, unitPrice: 2_000 },
  ];

  it('allocates merchandise coupon discount proportionally across partial returns', () => {
    const first = calculateReturnRefundAmount(
      items,
      [{ orderItemId: 'item-a', quantity: 1 }],
      [],
      300,
    );
    const second = calculateReturnRefundAmount(
      items,
      [{ orderItemId: 'item-b', quantity: 1 }],
      [{ orderItemId: 'item-a', quantity: 1 }],
      300,
    );

    expect(first).toBe(925);
    expect(second).toBe(1_850);
    expect(first + second).toBe(2_775);
  });

  it('does not subtract free-shipping discounts from returned merchandise', () => {
    expect(calculateReturnRefundAmount(
      items,
      [{ orderItemId: 'item-a', quantity: 1 }],
      [],
      1_200,
      true,
    )).toBe(1_000);
  });

  it('rejects cumulative refunds beyond purchased quantities', () => {
    expect(() => calculateReturnRefundAmount(
      items,
      [{ orderItemId: 'item-a', quantity: 2 }],
      [{ orderItemId: 'item-a', quantity: 1 }],
      0,
    )).toThrow('Refunded quantities exceed purchased items.');
  });

  it('restocks product and variant inventory exactly through their own stock records', async () => {
    const updateProduct = vi.fn().mockResolvedValue({ count: 1 });
    const updateVariant = vi.fn(async ({ where }: { where: { id: string } }) => ({
      count: where.id === 'variant-a' ? 1 : 0,
    }));
    const transaction = {
      product: { updateMany: updateProduct },
      productVariant: { updateMany: updateVariant },
    } as unknown as Prisma.TransactionClient;
    const returnedItems = [
      { id: 'plain', quantity: 1, unitPrice: 1_000, productId: 'product-a', variantId: null, variantName: null },
      { id: 'variant', quantity: 1, unitPrice: 1_000, productId: 'product-b', variantId: 'variant-a', variantName: 'Small' },
      { id: 'removed-variant', quantity: 1, unitPrice: 1_000, productId: 'product-c', variantId: 'variant-gone', variantName: 'Large' },
    ];

    await expect(restockReturnedItems(
      transaction,
      returnedItems,
      returnedItems.map((item) => ({ orderItemId: item.id, quantity: 1 })),
    )).resolves.toEqual({ restockedQuantity: 2, unstockableQuantity: 1 });
    expect(updateProduct).toHaveBeenCalledTimes(1);
    expect(updateVariant).toHaveBeenCalledTimes(2);
  });
});

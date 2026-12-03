import type { FulfillmentTargetStatus } from '@api/lib/order-fulfillment-status';

export class FulfillmentRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'FulfillmentRequestError';
  }
}

export async function advanceOrderFulfillment(
  _orderId: string,
  _nextStatus: FulfillmentTargetStatus,
  _adminId: string,
  _dispatch?: { provider: string; reference: string },
) {
  void _orderId;
  void _nextStatus;
  void _adminId;
  void _dispatch;
  throw new FulfillmentRequestError(
    'Direct order status changes are disabled. Use the approved packaging and dispatch workflow.',
    409,
  );
}

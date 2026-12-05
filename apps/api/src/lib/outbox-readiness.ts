export const outboundEventTypes = [
  'order.created',
  'payment.confirmed',
  'payment.refunded',
  'fulfillment.updated',
  'delivery.attempted',
  'return.requested',
  'return.decided',
] as const;

export type OutboundEventType = typeof outboundEventTypes[number];

export type OutboundEvent<TPayload = unknown> = {
  id: string;
  type: OutboundEventType;
  occurredAt: Date;
  aggregateId: string;
  payload: TPayload;
};

export interface OutboundEventPublisher {
  publish(event: OutboundEvent): Promise<void>;
}

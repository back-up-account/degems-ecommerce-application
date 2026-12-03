export const customerTrackingStages = [
  { status: 'PAYMENT_CONFIRMED', label: 'Payment confirmed', description: 'Payment has been successfully received.' },
  { status: 'AWAITING_PROCESSING', label: 'Order processing', description: 'The order is being received and prepared.' },
  { status: 'FORWARD_TO_PACKAGING', label: 'Forwarded to packaging', description: 'The order has been forwarded to the packaging team.' },
  { status: 'PACKAGING_IN_PROGRESS', label: 'Packaging in progress', description: 'The packaging team is preparing the items.' },
  { status: 'READY_FOR_DISPATCH', label: 'Ready for dispatch', description: 'The package is ready for collection.' },
  { status: 'DISPATCH_ASSIGNED', label: 'Rider assigned', description: 'A rider has been assigned to the order.' },
  { status: 'DISPATCHED', label: 'Dispatched', description: 'The assigned rider has collected the package.' },
  { status: 'IN_TRANSIT', label: 'In transit', description: 'The order is on its way to the customer.' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for delivery', description: 'The rider is approaching or contacting the customer.' },
  { status: 'DELIVERY_FAILED', label: 'Delivery attempt unsuccessful', description: 'A delivery attempt was unsuccessful.' },
  { status: 'RESCHEDULED', label: 'Delivery rescheduled', description: 'The delivery has been rescheduled.' },
  { status: 'DELIVERED', label: 'Delivered', description: 'The customer has received the items.' },
] as const;

export type CustomerTrackingEvent = {
  status: string;
  description: string | null;
  createdAt: Date | string;
  rescheduledAt?: Date | string | null;
};

type CustomerDeliveryAttempt = {
  status: string;
  occurredAt: Date | string;
  rescheduledAt: Date | string | null;
};

export function mergeDeliveryAttemptTrackingEvents(
  events: CustomerTrackingEvent[],
  attempts: CustomerDeliveryAttempt[],
) {
  const attemptsByStatus = new Map<string, CustomerDeliveryAttempt[]>();
  for (const attempt of attempts) {
    const eventStatus = ['FAILED', 'CUSTOMER_UNAVAILABLE', 'INCORRECT_ADDRESS'].includes(attempt.status)
      ? 'DELIVERY_FAILED'
      : attempt.status === 'RESCHEDULED' ? 'RESCHEDULED' : null;
    if (!eventStatus) continue;
    const matching = attemptsByStatus.get(eventStatus) ?? [];
    matching.push(attempt);
    attemptsByStatus.set(eventStatus, matching);
  }

  const merged = events.map((event) => {
    const matching = attemptsByStatus.get(event.status);
    const attempt = matching?.pop();
    return attempt
      ? { ...event, createdAt: attempt.occurredAt, rescheduledAt: attempt.rescheduledAt }
      : event;
  });

  for (const [status, matching] of attemptsByStatus) {
    for (const attempt of matching) {
      merged.push({
        status,
        description: null,
        createdAt: attempt.occurredAt,
        rescheduledAt: attempt.rescheduledAt,
      });
    }
  }

  return merged.sort((first, second) => (
    new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime()
  ));
}

export function latestCustomerStage(events: CustomerTrackingEvent[]) {
  const latest = events.reduce<CustomerTrackingEvent | null>((current, event) => {
    if (!current) return event;
    return new Date(event.createdAt).getTime() >= new Date(current.createdAt).getTime() ? event : current;
  }, null);
  if (!latest) return { index: -1, status: null as string | null };

  const progressStatus = ['DELIVERY_FAILED', 'RESCHEDULED'].includes(latest.status)
    ? 'READY_FOR_DISPATCH'
    : latest.status;
  return {
    index: customerTrackingStages.findIndex((stage) => stage.status === progressStatus),
    status: latest.status,
  };
}

export function customerStageLabel(status: string) {
  return customerTrackingStages.find((stage) => stage.status === status)?.label
    ?? status.toLowerCase().replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

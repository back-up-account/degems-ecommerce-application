export const MAX_DELIVERY_DEADLINE_DAYS = 3;

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

export function calculateDeliveryDeadline(
  paymentConfirmedAt: Date,
  configuredDays: number,
  existingDeadlineAt: Date | null,
) {
  if (!Number.isFinite(paymentConfirmedAt.getTime())) {
    throw new RangeError('Payment confirmation time must be a valid date.');
  }
  if (!Number.isInteger(configuredDays) || configuredDays < 1 || configuredDays > MAX_DELIVERY_DEADLINE_DAYS) {
    throw new RangeError(`Delivery deadline must be between 1 and ${MAX_DELIVERY_DEADLINE_DAYS} days.`);
  }

  const maximumDeadlineAt = new Date(paymentConfirmedAt.getTime() + configuredDays * DAY_IN_MILLISECONDS);
  if (existingDeadlineAt
    && Number.isFinite(existingDeadlineAt.getTime())
    && existingDeadlineAt > paymentConfirmedAt
    && existingDeadlineAt <= maximumDeadlineAt) {
    return existingDeadlineAt;
  }

  return maximumDeadlineAt;
}

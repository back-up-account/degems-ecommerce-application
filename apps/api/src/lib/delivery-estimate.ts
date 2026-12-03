export type DeliveryCalendarRange = {
  startDate: string;
  endDate: string;
};

function getLagosCalendarDate(value: Date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = (type: 'year' | 'month' | 'day') => parts.find((item) => item.type === type)?.value;
  const year = part('year');
  const month = part('month');
  const day = part('day');
  if (!year || !month || !day) throw new Error('Could not determine the current Africa/Lagos calendar date.');
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
}

function addBusinessDays(start: Date, businessDays: number) {
  const date = new Date(start);
  let remaining = businessDays;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const weekday = date.getUTCDay();
    if (weekday !== 0 && weekday !== 6) remaining -= 1;
  }
  return date.toISOString().slice(0, 10);
}

export function calculateDeliveryCalendarRange(
  minBusinessDays: number,
  maxBusinessDays: number,
  confirmedAt: Date = new Date(),
): DeliveryCalendarRange {
  if (!Number.isSafeInteger(minBusinessDays) || !Number.isSafeInteger(maxBusinessDays)
    || minBusinessDays < 1 || maxBusinessDays < minBusinessDays || maxBusinessDays > 30) {
    throw new RangeError('Delivery estimate must be an integer range between 1 and 30 business days.');
  }
  if (Number.isNaN(confirmedAt.getTime())) throw new RangeError('Delivery estimate anchor must be a valid date.');

  const start = getLagosCalendarDate(confirmedAt);
  return {
    startDate: addBusinessDays(start, minBusinessDays),
    endDate: addBusinessDays(start, maxBusinessDays),
  };
}

export function formatDeliveryCalendarRange(startDate: string, endDate: string) {
  const formatDate = (date: string) => {
    const parsed = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw new RangeError('Delivery estimate calendar date must use YYYY-MM-DD format.');
    }
    return new Intl.DateTimeFormat('en-NG', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  };
  const formattedStart = formatDate(startDate);
  return startDate === endDate ? formattedStart : `${formattedStart} – ${formatDate(endDate)}`;
}

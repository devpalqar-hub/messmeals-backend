/**
 * Delivery days are India calendar days, independent of the server's or the
 * client's timezone. New rows store a day as UTC midnight ('2026-12-29T00:00Z').
 * Older rows may hold India midnight ('2026-12-28T18:30Z') or a full timestamp,
 * so reads must match the whole India day rather than an exact instant.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 'YYYY-MM-DD' for the India calendar day of the input (default: now).
 * A date-only string is returned as is. Invalid input returns ''.
 */
export function dayKey(input: string | Date = new Date()): string {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return input;
  }
  const date = new Date(input);
  if (isNaN(date.getTime())) return '';
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** The value to store for a delivery day. Invalid input gives an Invalid Date. */
export function toDeliveryDate(input?: string | Date): Date {
  return new Date(`${dayKey(input)}T00:00:00.000Z`);
}

/** First instant of the India day. */
export function dayStart(input?: string | Date): Date {
  return new Date(toDeliveryDate(input).getTime() - IST_OFFSET_MS);
}

/** First instant after the India day (use with `lt`). */
export function dayEnd(input?: string | Date): Date {
  return new Date(dayStart(input).getTime() + DAY_MS);
}

/** Prisma date filter covering one India day, or a range of them. */
export function dayRange(from?: string | Date, to: string | Date | undefined = from) {
  const a = dayStart(from);
  const b = dayStart(to);
  return {
    gte: a <= b ? a : b,
    lt: new Date(Math.max(a.getTime(), b.getTime()) + DAY_MS),
  };
}


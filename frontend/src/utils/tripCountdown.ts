import { convertDateTimeLocalToISO } from './timezone';

export interface TimeRemaining {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMilliseconds: number;
}

/** Time left until `targetDate`, split into days, hours, minutes and seconds (all zero once it has passed). */
export function calculateTimeRemaining(targetDate: Date, now: Date = new Date()): TimeRemaining {
  const diff = targetDate.getTime() - now.getTime();

  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, totalMilliseconds: 0 };
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  return { days, hours, minutes, seconds, totalMilliseconds: diff };
}

/**
 * Approximate a day count as a rounded number of weeks or months, e.g. "2 months".
 * Rounds to nearest rather than truncating so 55 days reads as "2 months", not "1".
 */
export function formatApproximateDuration(days: number): string {
  const [amount, unit] =
    days >= 30 ? [Math.round(days / 30), 'month'] : [Math.round(days / 7), 'week'];
  return `${amount} ${unit}${amount !== 1 ? 's' : ''}`;
}

/**
 * The instant a trip's date-only start (or the last millisecond of its end date) falls on the
 * viewer's home clock: a trip "starts" at midnight of its start date wherever the user lives.
 */
export function tripDateToInstant(dateStr: string, isEndOfDay: boolean, homeTimezone: string): Date {
  const datePart = dateStr.split('T')[0]; // YYYY-MM-DD
  try {
    const start = new Date(convertDateTimeLocalToISO(`${datePart}T00:00`, homeTimezone));
    if (Number.isNaN(start.getTime())) throw new Error('Invalid date');
    // Last millisecond of the day = next midnight - 1ms (handles 23/25-hour DST days)
    if (!isEndOfDay) return start;
    const [y, m, d] = datePart.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1, d + 1));
    const nextDate = next.toISOString().split('T')[0];
    return new Date(
      new Date(convertDateTimeLocalToISO(`${nextDate}T00:00`, homeTimezone)).getTime() - 1
    );
  } catch {
    const [year, month, day] = datePart.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (isEndOfDay) date.setHours(23, 59, 59, 999);
    return date;
  }
}

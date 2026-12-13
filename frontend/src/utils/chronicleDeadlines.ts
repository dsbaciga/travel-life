import { DEADLINE_KIND_LABELS, type BookingDeadline } from '../types/bookingDeadline';

/**
 * The booking deadlines still ahead and not dismissed, soonest first. A deadline that has passed
 * is not listed: the Deadlines tab keeps the full list.
 */
export function upcomingDeadlines(
  deadlines: BookingDeadline[],
  now: Date = new Date(),
  limit = 3
): BookingDeadline[] {
  const cutoff = now.getTime();
  return deadlines
    .filter((d) => !d.dismissedAt && Date.parse(d.dueAt) >= cutoff)
    .sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
    .slice(0, limit);
}

/** How far ahead the Go phase looks: on the road only something about to happen is worth the space. */
const DUE_SOON_MS = 2 * 24 * 60 * 60 * 1000;

/** The upcoming deadlines due within two days (an online check-in, a last day to cancel), soonest first. */
export function deadlinesDueSoon(deadlines: BookingDeadline[], now: Date = new Date()): BookingDeadline[] {
  const horizon = now.getTime() + DUE_SOON_MS;
  return upcomingDeadlines(deadlines, now).filter((d) => Date.parse(d.dueAt) <= horizon);
}

/** What a deadline is called: its own title, else the kind ("Free cancellation ends"). */
export function deadlineLabel(deadline: BookingDeadline): string {
  return deadline.title?.trim() || DEADLINE_KIND_LABELS[deadline.kind];
}

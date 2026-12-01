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

/** What a deadline is called: its own title, else the kind ("Free cancellation ends"). */
export function deadlineLabel(deadline: BookingDeadline): string {
  return deadline.title?.trim() || DEADLINE_KIND_LABELS[deadline.kind];
}

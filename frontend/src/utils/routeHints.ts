import type { UnloggedStopHint } from '../types/tripTrack';

/** "45 min", "1 h", "1 h 20 min". */
export function formatStopDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** One key per trip and signed-in user, so a shared browser keeps each person's choices. */
export const routeDismissalsKey = (tripId: number, userId: number | null | undefined) =>
  `route-hints-dismissed:${tripId}:${userId ?? 'guest'}`;

/** The id a dismissal is remembered by: an item id, or a stop's day and start time. */
export const skippedHintId = (day: string, itemId: number) => `skipped:${day}:${itemId}`;
export const stopHintId = (day: string, stop: Pick<UnloggedStopHint, 'startedAt'>) =>
  `stop:${day}:${stop.startedAt}`;

export function readDismissals(key: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []);
  } catch {
    // Storage blocked or corrupt: nothing is dismissed.
    return new Set();
  }
}

export function writeDismissals(key: string, ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // Not saved, but the card still hides it for this visit.
  }
}

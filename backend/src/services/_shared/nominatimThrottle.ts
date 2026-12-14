/**
 * Process-wide pacing for the public OpenStreetMap Nominatim server, whose usage policy
 * allows at most one request a second. Every caller that talks to it from the backend waits
 * here first, so a bulk import and a user's search share one budget. A self-hosted Nominatim
 * has no such limit and is never throttled.
 *
 * The queue is bounded so it cannot stall everyone: a caller is refused at once, without
 * booking a slot, when its slot is further away than its maximum wait, or when that user
 * already has several slots waiting.
 */

export const NOMINATIM_MIN_INTERVAL_MS = 1000;
/** Longest a caller waits for a slot unless it passes a shorter limit. */
export const NOMINATIM_MAX_WAIT_MS = 8000;
/** Slots one user may have waiting at the same time. */
export const NOMINATIM_MAX_WAITING_PER_USER = 3;

/** Thrown when the queue is too long to wait for. Nothing was booked. */
export class NominatimBusyError extends Error {
  constructor() {
    super('The Nominatim queue is full.');
    this.name = 'NominatimBusyError';
  }
}

export interface NominatimSlotOptions {
  /** Whose request this is; limits how many slots one user can hold waiting. */
  userId?: number;
  /** Refuse instead of waiting longer than this (never more than the default maximum). */
  maxWaitMs?: number;
  /** Waits between requests; injectable so tests do not sleep. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let nextSlotAt = 0;
const waitingByUser = new Map<number, number>();

/** True for the public OpenStreetMap instance (nominatim.openstreetmap.org and its mirrors). */
export function isPublicNominatim(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'openstreetmap.org' || host.endsWith('.openstreetmap.org');
  } catch {
    return false;
  }
}

/**
 * Reserves the next one-second slot and resolves when it arrives. Slots are handed out in call
 * order. Throws NominatimBusyError, booking nothing, when the wait would be too long.
 */
export async function waitForNominatimSlot(options: NominatimSlotOptions = {}): Promise<void> {
  const sleep = options.sleep ?? defaultSleep;
  const maxWait = Math.max(0, Math.min(options.maxWaitMs ?? NOMINATIM_MAX_WAIT_MS, NOMINATIM_MAX_WAIT_MS));
  const now = Date.now();
  const slot = Math.max(now, nextSlotAt);
  const wait = slot - now;
  if (wait <= 0) {
    nextSlotAt = slot + NOMINATIM_MIN_INTERVAL_MS;
    return;
  }

  const { userId } = options;
  const waiting = userId === undefined ? 0 : (waitingByUser.get(userId) ?? 0);
  if (wait > maxWait || waiting >= NOMINATIM_MAX_WAITING_PER_USER) throw new NominatimBusyError();

  nextSlotAt = slot + NOMINATIM_MIN_INTERVAL_MS;
  if (userId !== undefined) waitingByUser.set(userId, waiting + 1);
  try {
    await sleep(wait);
  } finally {
    if (userId !== undefined) {
      const left = (waitingByUser.get(userId) ?? 1) - 1;
      if (left <= 0) waitingByUser.delete(userId);
      else waitingByUser.set(userId, left);
    }
  }
}

/** Test hook: forget reserved slots. */
export function resetNominatimThrottle(): void {
  nextSlotAt = 0;
  waitingByUser.clear();
}

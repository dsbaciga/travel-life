/**
 * Process-wide pacing for the public OpenStreetMap Nominatim server, whose usage policy
 * allows at most one request a second. Every caller that talks to it from the backend waits
 * here first, so a bulk import and a user's search share one budget. A self-hosted Nominatim
 * has no such limit and is never throttled.
 */

export const NOMINATIM_MIN_INTERVAL_MS = 1000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let nextSlotAt = 0;

/** True for the public OpenStreetMap instance (nominatim.openstreetmap.org and its mirrors). */
export function isPublicNominatim(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'openstreetmap.org' || host.endsWith('.openstreetmap.org');
  } catch {
    return false;
  }
}

/** Reserves the next one-second slot and resolves when it arrives. Slots are handed out in call order. */
export async function waitForNominatimSlot(sleep: (ms: number) => Promise<void> = defaultSleep): Promise<void> {
  const now = Date.now();
  const slot = Math.max(now, nextSlotAt);
  nextSlotAt = slot + NOMINATIM_MIN_INTERVAL_MS;
  const wait = slot - now;
  if (wait > 0) await sleep(wait);
}

/** Test hook: forget reserved slots. */
export function resetNominatimThrottle(): void {
  nextSlotAt = 0;
}

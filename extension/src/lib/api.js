// @ts-check
import { ApiError, errorForStatus } from './errors.js';

/**
 * @typedef {{ id: number, title: string, startDate: string | null, endDate: string | null, status: string }} Trip
 * @typedef {{ userId: number, username: string, trips: Trip[] }} Context
 * @typedef {{ url: string, tripId: number | null, title?: string, notes?: string }} LinkInput
 */

export const TIMEOUT_MS = 15_000;

/**
 * @param {{ origin: string, token: string, fetchImpl?: typeof fetch, timeoutMs?: number }} options
 */
export function createClient({ origin, token, fetchImpl = fetch, timeoutMs = TIMEOUT_MS }) {
  /**
   * @param {string} path
   * @param {{ method?: string, body?: unknown, forTrip?: boolean }} [options]
   * @returns {Promise<any>} the envelope's `data`
   */
  async function request(path, { method = 'GET', body, forTrip = false } = {}) {
    /** @type {Record<string, string>} */
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    // Only this request creates something, so losing its answer leaves a doubt.
    const sends = method === 'POST';
    if (globalThis.navigator?.onLine === false) throw new ApiError('offline');

    let response;
    let text;
    try {
      response = await fetchImpl(`${origin}/api/browser-extension/${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        // The app's own cookie would turn this into a browser session and fail CSRF.
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new ApiError(timedOut ? 'timeout' : sends ? 'unconfirmed' : 'offline');
    }

    if (!response.ok) throw errorForStatus(response.status, { forTrip, sends, body: text });
    if (response.status === 204) return null;

    // A 200 from something else (a proxy sign-in page, say) is not a success.
    let envelope;
    try {
      envelope = JSON.parse(text);
    } catch {
      throw new ApiError('server');
    }
    if (envelope?.status !== 'success') throw new ApiError('server');
    return envelope.data ?? null;
  }

  return {
    /** @returns {Promise<Context>} */
    async getContext() {
      const data = await request('context');
      if (!Number.isInteger(data?.userId) || typeof data.username !== 'string' || !Array.isArray(data.trips)) throw new ApiError('server');
      return data;
    },
    /** @param {LinkInput} link */
    saveLink(link) {
      return request('links', { method: 'POST', body: link, forTrip: link.tripId !== null });
    },
    revoke() {
      return request('connection', { method: 'DELETE' });
    },
  };
}

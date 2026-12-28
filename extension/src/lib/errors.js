// @ts-check

/**
 * @typedef {'offline' | 'unconfirmed' | 'timeout' | 'full' | 'revoked' | 'trip_unavailable' | 'other_account' | 'invalid_url'
 *   | 'rate_limited' | 'outdated_server' | 'server' | 'not_connected' | 'no_permission'
 *   | 'unsupported_page'} ErrorKind
 */

/** @type {Record<ErrorKind, string>} */
export const MESSAGES = {
  offline: "Can't reach your server. Check your connection and try again.",
  unconfirmed: 'Lost the connection to your server. Check Travel Life before trying again.',
  full: '50 links are already waiting. Try again or dismiss some, then save this one.',
  timeout: 'Your server took too long to answer. Check Travel Life before trying again.',
  revoked: 'The connection was turned off in Travel Life. Connect again in the extension options.',
  trip_unavailable: "That trip isn't available any more. Choose where to save.",
  other_account: 'This link was kept for a different account. Choose where to save it.',
  invalid_url: "Travel Life can't save this address.",
  rate_limited: 'Too many tries at once. Wait a few minutes, then try again.',
  outdated_server: "Your server can't take links from the extension yet. Update Travel Life.",
  server: "Your server couldn't finish that. Try again.",
  not_connected: 'Connect to Travel Life, then try again.',
  no_permission: 'Chrome no longer lets the extension reach your server. Allow access in the extension options.',
  unsupported_page: "This page can't be saved. Only web pages can.",
};

export class ApiError extends Error {
  /**
   * @param {ErrorKind} kind
   * @param {string} [message]
   */
  constructor(kind, message = MESSAGES[kind]) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
  }
}

/**
 * Whether the body is Travel Life's `{ status: 'error' }` envelope.
 * @param {string} body
 */
function isOwnError(body) {
  try {
    return JSON.parse(body)?.status === 'error';
  } catch {
    return false;
  }
}

/**
 * Maps an unsuccessful HTTP answer to something a person can act on.
 * @param {number} status
 * @param {{ forTrip?: boolean, body?: string, sends?: boolean }} [context]
 *   `forTrip` when the request named a trip; `sends` when it would have saved something
 * @returns {ApiError}
 */
export function errorForStatus(status, { forTrip = false, body = '', sends = false } = {}) {
  // A proxy gave up waiting: the server behind it may still have saved the link.
  if (sends && (status === 502 || status === 504)) return new ApiError('unconfirmed');
  // These can also come from a proxy or a sign-in wall in front of the server.
  // Only Travel Life's own answer may turn the connection off or blame the trip.
  if ((status === 401 || status === 403 || status === 404) && !isOwnError(body)) {
    // A server from before the extension has no route, and answers with Express's own page.
    const noRoute = status === 404 && /Cannot (GET|POST|DELETE) \/api\/browser-extension\//.test(body);
    return new ApiError(noRoute ? 'outdated_server' : 'server');
  }
  if (status === 401) return new ApiError('revoked');
  if (status === 429) return new ApiError('rate_limited');
  if (status === 400) return new ApiError('invalid_url');
  if (forTrip && (status === 403 || status === 404)) return new ApiError('trip_unavailable');
  if (status === 404) return new ApiError('outdated_server');
  return new ApiError('server');
}

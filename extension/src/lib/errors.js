// @ts-check

/**
 * @typedef {'offline' | 'timeout' | 'revoked' | 'trip_unavailable' | 'other_account' | 'invalid_url'
 *   | 'rate_limited' | 'outdated_server' | 'server' | 'not_connected' | 'no_permission'
 *   | 'unsupported_page'} ErrorKind
 */

/** @type {Record<ErrorKind, string>} */
export const MESSAGES = {
  offline: "Can't reach your server. Check your connection and try again.",
  timeout: 'Your server took too long to answer. Check Travel Life before trying again.',
  revoked: 'The connection was turned off in Travel Life. Connect again in the extension options.',
  trip_unavailable: "That trip isn't available any more. Choose where to save.",
  other_account: 'This link was kept for a different account. Choose where to save it.',
  invalid_url: "Travel Life can't save this address.",
  rate_limited: 'Too many tries at once. Wait a few minutes, then try again.',
  outdated_server: "Your server can't take links from the extension yet. Update Travel Life.",
  server: "Your server couldn't finish that. Try again.",
  not_connected: 'Connect to Travel Life, then try again.',
  no_permission: 'Chrome no longer lets the extension reach your server. Connect again.',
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
 * Maps an unsuccessful HTTP answer to something a person can act on.
 * @param {number} status
 * @param {{ forTrip?: boolean }} [context] `forTrip` when the request named a trip
 * @returns {ApiError}
 */
export function errorForStatus(status, { forTrip = false } = {}) {
  if (status === 401) return new ApiError('revoked');
  if (status === 429) return new ApiError('rate_limited');
  if (status === 400) return new ApiError('invalid_url');
  if (forTrip && (status === 403 || status === 404)) return new ApiError('trip_unavailable');
  if (status === 404) return new ApiError('outdated_server');
  return new ApiError('server');
}

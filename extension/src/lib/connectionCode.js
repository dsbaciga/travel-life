// @ts-check

/**
 * @typedef {{ origin: string, token: string, permission: string }} ConnectionCode
 */

const TOKEN = /^tlx_[0-9a-f]{64}$/i;

/**
 * The host permission to ask for. Match patterns have no port, so this covers
 * whichever port the server listens on.
 * @param {string} origin
 * @returns {string}
 */
export function permissionPattern(origin) {
  const { protocol, hostname } = new URL(origin);
  return `${protocol}//${hostname}/*`;
}

/**
 * Reads a connection code of the form `https://server.example#tlx_<64 hex>`.
 * @param {string} input
 * @returns {ConnectionCode | null} null when the text is not a connection code
 */
export function parseConnectionCode(input) {
  const [address, token, ...rest] = input.trim().split('#');
  if (!address || !token || rest.length > 0 || !TOKEN.test(token)) return null;

  let url;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
  if (!isWeb || url.username || url.password || url.pathname !== '/' || url.search) return null;

  return { origin: url.origin, token, permission: permissionPattern(url.origin) };
}

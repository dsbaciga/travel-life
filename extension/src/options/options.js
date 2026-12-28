// @ts-check
import { chromeStore } from '../lib/chromeStore.js';
import { parseConnectionCode, permissionPattern } from '../lib/connectionCode.js';
import { optionsView } from '../lib/view.js';

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const form = /** @type {HTMLFormElement} */ (byId('form'));
const input = /** @type {HTMLInputElement} */ (byId('code'));
const connect = /** @type {HTMLButtonElement} */ (byId('connect'));
const disconnect = /** @type {HTMLButtonElement} */ (byId('disconnect'));

const allow = /** @type {HTMLButtonElement} */ (byId('allow'));

/** @type {import('../lib/controller.js').State} */
let state = {};

/**
 * @param {string} text
 * @param {'error' | 'success' | 'info'} [tone]
 */
function setStatus(text, tone = 'info') {
  byId('status').textContent = text;
  byId('status').dataset.tone = tone;
}

async function render() {
  state = await chromeStore.read();
  const { connection } = state;
  const hasAccess = connection
    ? await chrome.permissions.contains({ origins: [permissionPattern(connection.origin)] })
    : true;
  const view = optionsView(state, hasAccess, Date.now());

  byId('connected').hidden = !view.connected;
  form.hidden = view.connected;
  byId('access').hidden = !view.needsAccess;
  byId('revoked').hidden = !view.revoked;
  byId('revoked').textContent = 'The connection was turned off in Travel Life. Connect again with a new code.';
  byId('username').textContent = connection?.username ?? '';
  byId('server').textContent = connection?.origin ?? '';
  byId('unsaved-warning').hidden = !view.warning;
  byId('unsaved-warning').textContent = view.warning;
}

/**
 * Drops host access for a server that is no longer used.
 * @param {string | undefined} origin
 * @param {string} [keep] a pattern still in use
 */
async function releaseAccess(origin, keep) {
  if (!origin) return;
  const pattern = permissionPattern(origin);
  if (pattern !== keep) await chrome.permissions.remove({ origins: [pattern] }).catch(() => false);
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = parseConnectionCode(input.value);
  if (!code) {
    setStatus("That isn't a connection code. Copy the whole code from Travel Life Settings.", 'error');
    input.focus();
    return;
  }
  // Must be the first thing that waits: Chrome only shows the prompt while the
  // click that asked for it is still being handled.
  const request = chrome.permissions.request({ origins: [code.permission] });
  void finishConnecting(code, request);
});

/**
 * @param {import('../lib/connectionCode.js').ConnectionCode} code
 * @param {Promise<boolean>} request
 */
async function finishConnecting(code, request) {
  connect.disabled = true;
  try {
    if (!(await request)) {
      setStatus('The extension needs access to your server to save links. Connect again and choose Allow.', 'error');
      return;
    }
    setStatus('Connecting…');
    const previous = state.connection?.origin;
    const result = await chrome.runtime.sendMessage({ type: 'connect', code });
    if (!result.ok) {
      await releaseAccess(code.origin, previous && permissionPattern(previous));
      setStatus(result.message, 'error');
      return;
    }
    await releaseAccess(previous, code.permission);
    input.value = '';
    await render();
    setStatus('Connected. You can close this tab and start saving.', 'success');
    disconnect.focus();
  } catch {
    setStatus("Couldn't connect. Try again.", 'error');
  } finally {
    connect.disabled = false;
  }
}

disconnect.addEventListener('click', async () => {
  disconnect.disabled = true;
  setStatus('Disconnecting…');
  const origin = state.connection?.origin;
  try {
    // The server is told first, while the extension can still reach it.
    const { revoked } = await chrome.runtime.sendMessage({ type: 'disconnect' });
    await releaseAccess(origin);
    await render();
    if (revoked) setStatus('Disconnected', 'success');
    else {
      setStatus(
        "Disconnected here, but your server couldn't be reached. Turn this connection off in Travel Life Settings too.",
        'error',
      );
    }
    input.focus();
  } catch {
    setStatus("Couldn't disconnect. Try again.", 'error');
  } finally {
    disconnect.disabled = false;
  }
});

allow.addEventListener('click', () => {
  const origin = state.connection?.origin;
  if (!origin) return;
  // Asked straight from the click, or Chrome won't show the prompt.
  void chrome.permissions.request({ origins: [permissionPattern(origin)] }).then(async (granted) => {
    await render();
    if (granted) setStatus('Access allowed', 'success');
    else setStatus('Chrome still blocks your server. Choose Allow access, then Allow.', 'error');
  });
});

chrome.storage.local.onChanged.addListener(() => void render());
chrome.permissions.onAdded.addListener(() => void render());
chrome.permissions.onRemoved.addListener(() => void render());
void render();

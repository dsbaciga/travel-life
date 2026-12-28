// @ts-check
import { chromeStore } from '../lib/chromeStore.js';
import { INBOX, destinationFromValue } from '../lib/destination.js';
import { MESSAGES } from '../lib/errors.js';
import { checkUrl, hostOf } from '../lib/page.js';
import { chosenDestination, destinationSelect, failureStatus, keptLinks } from '../lib/view.js';

/** @param {string} id */
const byId = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
const form = /** @type {HTMLFormElement} */ (byId('form'));
const select = /** @type {HTMLSelectElement} */ (byId('destination'));
const notes = /** @type {HTMLTextAreaElement} */ (byId('notes'));
const save = /** @type {HTMLButtonElement} */ (byId('save'));

/** @type {import('../lib/controller.js').State} */
let state = {};
/** @type {chrome.tabs.Tab | undefined} */
let tab;
let saving = false;
let saved = false;
let renderedOptions = '';
let renderedUnsaved = '';
/**
 * A choice on its way to storage, shown (and saved to) until it lands.
 * @type {import('../lib/controller.js').Destination | null}
 */
let choosing = null;

/**
 * @param {string} text
 * @param {'error' | 'success' | 'info'} [tone]
 */
function setStatus(text, tone = 'info') {
  byId('status').textContent = text;
  byId('status').dataset.tone = tone;
}

function renderSelect() {
  const { options, value, note } = destinationSelect(state);

  // Rebuilding an open list would close it, so only do it when it has changed.
  const signature = JSON.stringify(options);
  if (signature !== renderedOptions) {
    renderedOptions = signature;
    select.replaceChildren(
      ...options.map((item) => {
        const option = new Option(item.label, item.value);
        option.disabled = item.value === '';
        return option;
      }),
    );
  }
  select.value = value;

  byId('destination-note').hidden = !note;
  byId('destination-note').textContent = note;
}

function renderForm() {
  const check = checkUrl(tab?.url);
  form.hidden = false;
  byId('page').hidden = !check.ok;
  byId('notes-field').hidden = !check.ok || saved;
  save.hidden = !check.ok || saved;
  byId('destination-field').hidden = saved;
  if (!check.ok) setStatus(check.message, 'error');

  byId('page-title').textContent = tab?.title || tab?.url || '';
  byId('page-host').textContent = hostOf(tab?.url ?? '');
  renderSelect();
  save.disabled = saving || chosenDestination(state) === null;
  save.textContent = saving ? 'Saving…' : 'Save';
}

/**
 * @param {string} label
 * @param {() => void} onClick
 * @param {string} name which link the button acts on, for screen readers
 */
function actionButton(label, onClick, name) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = label;
  button.setAttribute('aria-label', `${label}: ${name}`);
  button.addEventListener('click', () => {
    button.disabled = true;
    onClick();
  });
  return button;
}

/** @param {string} tag @param {string} className @param {string} text */
function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/**
 * @param {Record<string, unknown>} message
 * @returns {Promise<any>}
 */
function ask(message) {
  return chrome.runtime.sendMessage(message);
}

/** @param {Record<string, unknown>} message */
async function retry(message) {
  setStatus('Saving…');
  const result = await ask(message);
  if (result.ok) setStatus(`Saved to ${result.savedTo}`, 'success');
  else setStatus(result.message, 'error');
  // A failed retry can leave the list looking the same; redraw to re-enable it.
  renderedUnsaved = '';
  await reload();
}

function renderUnsaved() {
  const links = keptLinks(state, Date.now());
  const signature = JSON.stringify(links);
  if (signature === renderedUnsaved) return;
  renderedUnsaved = signature;

  byId('unsaved').hidden = links.length === 0;
  byId('unsaved-list').replaceChildren(
    ...links.map(({ id, name, forText, note, message, retry: again }) => {
      const item = element('li', 'card', '');
      item.append(element('p', 'clamp', name), element('p', 'muted', forText));
      if (note) item.append(element('p', 'muted', note));
      item.append(element('p', 'error', message));

      const actions = element('div', 'actions', '');
      if (again) {
        const request = { type: 'retry', id, destination: again.destination };
        actions.append(actionButton(again.label, () => void retry(request), name));
      }
      actions.append(actionButton('Dismiss', () => void ask({ type: 'dismiss', id }).then(reload), name));
      item.append(actions);
      return item;
    }),
  );
}

function render() {
  const connected = Boolean(state.connection?.token);
  byId('disconnected').hidden = connected;
  if (connected) {
    renderForm();
  } else {
    form.hidden = true;
    byId('disconnected-text').textContent = state.connection
      ? MESSAGES.revoked
      : 'Connect this browser to your Travel Life server to save links.';
    byId('connect').textContent = state.connection ? 'Connect again' : 'Connect';
  }
  renderUnsaved();
}

async function reload() {
  const stored = await chromeStore.read();
  state = choosing ? { ...stored, destination: choosing } : stored;
  render();
}

select.addEventListener('change', () => {
  const destination = destinationFromValue(select.value, state.trips ?? []);
  if (!destination) return;
  // Remembered the moment it is chosen, not when something is saved. The service
  // worker writes it, so it can't be overwritten by a refresh.
  choosing = destination;
  state = { ...state, destination };
  setStatus('');
  render();
  void ask({ type: 'setDestination', destination }).finally(() => {
    if (choosing === destination) choosing = null;
    return reload();
  });
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const destination = chosenDestination(state);
  if (saving || !destination || !tab?.url || !checkUrl(tab.url).ok) return;
  saving = true;
  setStatus('');
  render();

  let result;
  try {
    result = await ask({ type: 'save', request: { url: tab.url, title: tab.title, notes: notes.value, destination } });
  } catch {
    result = { ok: false, message: "Couldn't finish that. Try again." };
  }
  saving = false;
  saved = result.ok;
  await reload();
  if (result.ok) setStatus(`✓ Saved to ${result.savedTo}`, 'success');
  // When signed out the panel above already says why.
  else setStatus(failureStatus(result), 'error');
});

notes.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) form.requestSubmit();
});

for (const id of ['options', 'connect']) {
  byId(id).addEventListener('click', () => void chrome.runtime.openOptionsPage());
}

async function start() {
  // Both are local, so the popup paints without waiting for the server.
  const [stored, tabs] = await Promise.all([
    chromeStore.read(),
    chrome.tabs.query({ active: true, currentWindow: true }),
  ]);
  state = stored;
  tab = tabs[0];
  render();
  if (!save.hidden && !save.disabled) save.focus();

  chrome.storage.local.onChanged.addListener(() => void reload());

  if (!state.connection?.token) return;
  const result = await ask({ type: 'refresh' });
  if (!result.ok && result.kind !== 'revoked') {
    byId('stale-note').textContent =
      result.kind === 'no_permission' ? MESSAGES.no_permission : "Couldn't update your trips, so this is the last list.";
    byId('stale-note').hidden = false;
  }
}

void start();

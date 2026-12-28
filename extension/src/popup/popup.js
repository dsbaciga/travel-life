// @ts-check
import { chromeStore } from '../lib/chromeStore.js';
import { accountOf, isForAnotherAccount } from '../lib/controller.js';
import {
  INBOX,
  destinationFromValue,
  destinationName,
  hasTrip,
  tripLabel,
  valueOfDestination,
} from '../lib/destination.js';
import { MESSAGES } from '../lib/errors.js';
import { checkUrl, hostOf } from '../lib/page.js';
import { visibleUnsaved } from '../lib/unsaved.js';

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
 * @param {string} text
 * @param {'error' | 'success' | 'info'} [tone]
 */
function setStatus(text, tone = 'info') {
  byId('status').textContent = text;
  byId('status').dataset.tone = tone;
}

/** The remembered destination, or null if its trip is no longer listed. */
function chosenDestination() {
  const destination = state.destination ?? INBOX;
  return hasTrip(destination.tripId, state.trips ?? []) ? destination : null;
}

function renderSelect() {
  const trips = state.trips ?? [];
  const options = [
    { value: 'inbox', label: 'Inbox' },
    ...trips.map((trip) => ({ value: String(trip.id), label: tripLabel(trip) })),
  ];
  const chosen = chosenDestination();
  if (!chosen) options.unshift({ value: '', label: 'Choose a trip or the Inbox' });

  // Rebuilding an open list would close it, so only do it when it has changed.
  const signature = JSON.stringify(options);
  if (signature !== renderedOptions) {
    renderedOptions = signature;
    select.replaceChildren(
      ...options.map(({ value, label }) => {
        const option = new Option(label, value);
        option.disabled = value === '';
        return option;
      }),
    );
  }
  select.value = chosen ? valueOfDestination(chosen) : '';

  const note = byId('destination-note');
  note.hidden = chosen !== null;
  note.textContent = chosen
    ? ''
    : `“${destinationName(state.destination)}” isn't available any more. Choose where to save.`;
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
  save.disabled = saving || chosenDestination() === null;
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
  const entries = visibleUnsaved(state.unsaved ?? [], Date.now()).reverse();
  const current = chosenDestination();
  const account = accountOf(state.connection);
  const connected = Boolean(state.connection?.token);

  const signature = JSON.stringify([entries, current, state.trips, account, connected]);
  if (signature === renderedUnsaved) return;
  renderedUnsaved = signature;

  byId('unsaved').hidden = entries.length === 0;
  byId('unsaved-list').replaceChildren(
    ...entries.map((entry) => {
      const name = entry.title || entry.url;
      const item = element('li', 'card', '');
      item.append(element('p', 'clamp', name));
      const foreign = isForAnotherAccount(entry, state.connection);
      const to = destinationName({ tripId: entry.tripId, title: entry.tripTitle });
      item.append(element('p', 'muted', foreign ? `For ${to} on another account` : `For ${to}`), element('p', 'error', entry.message));

      const actions = element('div', 'actions', '');
      const originalWorks = !foreign && hasTrip(entry.tripId, state.trips ?? []);
      if (connected && originalWorks) {
        actions.append(actionButton('Try again', () => void retry({ type: 'retry', id: entry.id }), name));
      } else if (connected && current) {
        actions.append(
          actionButton(
            `Save to ${destinationName(current)}`,
            () => void retry({ type: 'retry', id: entry.id, destination: current }),
            name,
          ),
        );
      }
      actions.append(
        actionButton(
          'Dismiss',
          () => void ask({ type: 'dismiss', id: entry.id }).then(reload),
          name,
        ),
      );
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
  state = await chromeStore.read();
  render();
}

select.addEventListener('change', () => {
  const destination = destinationFromValue(select.value, state.trips ?? []);
  if (!destination) return;
  // Remembered the moment it is chosen, not when something is saved.
  state = { ...state, destination };
  void chromeStore.write({ destination });
  setStatus('');
  render();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const destination = chosenDestination();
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
  // The reason is on the kept link below, so it isn't repeated here.
  else if (result.kind !== 'revoked') setStatus("Couldn't save. The link is kept below.", 'error');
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
    byId('stale-note').textContent = "Couldn't update your trips, so this is the last list.";
    byId('stale-note').hidden = false;
  }
}

void start();

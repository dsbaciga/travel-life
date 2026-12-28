// @ts-check
import { chromeStore } from './lib/chromeStore.js';
import { createController } from './lib/controller.js';
import { INBOX, menuTitle } from './lib/destination.js';
import { visibleUnsaved } from './lib/unsaved.js';
import { waitingTitle } from './lib/view.js';

const BADGE_MS = 4000;
const MENU_PAGE = 'save-page';
const MENU_LINK = 'save-link';
const WEB_PAGES = ['http://*/*', 'https://*/*'];

const controller = createController({
  store: chromeStore,
  hasPermission: (pattern) => chrome.permissions.contains({ origins: [pattern] }),
});

/** @type {ReturnType<typeof setTimeout> | undefined} */
let flashTimer;
/** True while the result of a save is showing over the standing badge. */
let flashing = false;

/**
 * @param {string} text
 * @param {string} title
 * @param {string} [color]
 */
async function setBadge(text, title, color = '#b91c1c') {
  await chrome.action.setBadgeBackgroundColor({ color });
  await chrome.action.setBadgeTextColor({ color: '#ffffff' });
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title });
}

/** The standing badge: "!" for as long as a link is waiting. It comes from storage alone. */
async function showWaiting() {
  const { unsaved = [] } = await chromeStore.read();
  if (flashing) return;
  const count = visibleUnsaved(unsaved, Date.now()).length;
  await setBadge(count ? '!' : '', waitingTitle(count));
}

/** @param {import('./lib/controller.js').Result} result */
async function showBadge(result) {
  clearTimeout(flashTimer);
  flashing = true;
  if (result.ok) await setBadge('✓', `Saved to ${result.savedTo}`, '#15803d');
  else await setBadge('!', result.message);
  // Short enough to fire before an idle worker is stopped; the call at the
  // bottom of this file catches the case where it doesn't.
  flashTimer = setTimeout(() => {
    flashing = false;
    void showWaiting();
  }, BADGE_MS);
}

/**
 * A save made without the popup. The trip list is brought up to date afterwards, as only
 * the popup does that otherwise, and a trip archived since would keep taking links.
 * @param {import('./lib/controller.js').SaveRequest} request
 */
async function quickSave(request) {
  await showBadge(await controller.save(request));
  await controller.refresh();
}

async function updateMenus() {
  const { destination = INBOX, trips = [] } = await chromeStore.read();
  await Promise.all(
    /** @type {const} */ ([
      [MENU_PAGE, 'page'],
      [MENU_LINK, 'link'],
    ]).map(([id, what]) =>
      chrome.contextMenus.update(id, { title: menuTitle(what, destination, trips) }).catch(() => {}),
    ),
  );
}

async function createMenus() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: MENU_PAGE,
    title: 'Save page to Travel Life',
    contexts: ['page', 'selection', 'image', 'video'],
    documentUrlPatterns: WEB_PAGES,
  });
  chrome.contextMenus.create({
    id: MENU_LINK,
    title: 'Save link to Travel Life',
    contexts: ['link'],
    targetUrlPatterns: WEB_PAGES,
  });
  await updateMenus();
}

chrome.runtime.onInstalled.addListener(() => void createMenus());
chrome.runtime.onStartup.addListener(() => {
  void createMenus();
  void controller.refresh();
});

chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.destination || changes.trips || changes.connection) void updateMenus();
  if (changes.unsaved) void showWaiting();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  // A link is saved without a title so the server reads it from the page itself.
  const request =
    info.menuItemId === MENU_LINK
      ? { url: info.linkUrl ?? '' }
      : { url: info.pageUrl ?? tab?.url ?? '', title: tab?.title };
  void quickSave(request);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command !== 'save-page') return;
  void quickSave({ url: tab?.url ?? '', title: tab?.title });
});

/** @param {any} message */
function handle(message) {
  switch (message?.type) {
    case 'setDestination':
      return controller.setDestination(message.destination);
    case 'save':
      return controller.save(message.request);
    case 'retry':
      return controller.retry(message.id, message.destination);
    case 'dismiss':
      return controller.dismiss(message.id);
    case 'refresh':
      return controller.refresh();
    case 'connect':
      return controller.connect(message.code);
    case 'disconnect':
      return controller.disconnect();
    default:
      return null;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;
  const work = handle(message);
  if (!work) return false;
  work.then(sendResponse, (error) => {
    console.error('Travel Life extension request failed', error);
    sendResponse({ ok: false, kind: 'server', message: "Couldn't finish that. Try again." });
  });
  return true;
});

void showWaiting();

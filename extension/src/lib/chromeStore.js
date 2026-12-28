// @ts-check

/** @typedef {import('./controller.js').State} State */

const KEYS = ['connection', 'trips', 'destination', 'unsaved'];

/** @type {import('./controller.js').Store} */
export const chromeStore = {
  async read() {
    return /** @type {State} */ (await chrome.storage.local.get(KEYS));
  },
  async write(patch) {
    await chrome.storage.local.set(patch);
  },
  async clear() {
    await chrome.storage.local.remove(KEYS);
  },
};

# Travel Life browser extension

Save links to your Travel Life Inbox, or straight to a trip, as you find them. It works in
Chrome 123 or newer and other Chromium browsers. It is not in the Chrome Web Store: you load
it from this folder.

## Install

1. Get this `extension` folder onto your computer (clone the repository, or download it from
   GitHub and unzip it). Keep it somewhere permanent, because Chrome runs it from there.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.
4. Pin **Travel Life** from the puzzle-piece menu so its button stays in the toolbar.

To update, replace the folder's contents and click the reload arrow on `chrome://extensions`.

## Connect

1. In Travel Life, go to **Settings > Integrations > Browser extension**, choose
   **Connect a browser** and copy the connection code. It looks like `https://travel.example.com#tlx_…`.
2. Open the extension's options (the **Options** link in its popup), paste the code and click
   **Connect**.
3. Chrome asks to let the extension reach your server. Choose **Allow**.

Your server has to be at the root of its address. A server under a sub-path, such as
`https://example.com/travel`, is not supported.

The code is a password for adding links to your account, so don't share it. **Disconnect** in
the options page turns it off.

## Use

| To save | Do this |
| ------- | ------- |
| The page you're on | Click the toolbar button, then **Save** (or press Enter) |
| The page, without the popup | Press **Alt+Shift+S**, or right-click and choose **Save page to Travel Life** |
| A link on a page | Right-click it and choose **Save link to Travel Life** |

**Save to** picks the Inbox or a trip. The choice is remembered as soon as you make it, and
every way of saving uses it until you change it. The right-click menu names it.

If you save without the popup, the toolbar button shows a tick when the server has the link,
or **!** when it doesn't. A link that couldn't be saved waits in the popup under
**Not saved yet**, with its note and **Try again** and **Dismiss**, and **!** stays on the
button until none are left. Up to 50 links can wait; after that, new ones are refused until
you send or dismiss some.

If the connection dropped after a link was sent, it may have been saved anyway, so check
Travel Life before trying again. A second try can add it twice.

If the remembered trip is deleted, archived
or no longer shared with you, the extension asks you to choose again instead of picking for you.

Only web pages (`http` and `https`) can be saved. Browser pages, local files and the Chrome
Web Store can't.

If you remove the extension's access to your server in Chrome, open its options and click
**Allow access**. Don't disconnect: that removes waiting links and your trip choice.

If the shortcut does nothing, another extension may have it. Set it at
`chrome://extensions/shortcuts`.

## Permissions

| Permission | Why |
| ---------- | --- |
| `storage` | Keeps the connection, your trip list, the remembered trip and links not saved yet |
| `activeTab` | Reads the address and title of the current tab, only when you use the extension on it |
| `contextMenus` | Adds the right-click items |
| Access to your server | Asked when you connect, for your server's address only. Disconnect removes it |

`manifest.json` lists `http://*/*` and `https://*/*` as *optional* host permissions, because
your server can be at any address. Chrome grants nothing until you connect. The extension has
no content scripts, loads no remote code and sends data only to your server.

The connection token is stored in the browser profile (`chrome.storage.local`), which is not
encrypted. Anyone who can use your profile can use it.

## Development

There is no build step and there are no dependencies.

```bash
npm test                 # in extension/
npm run test:extension   # from the repository root
```

| Path | What |
| ---- | ---- |
| `src/lib/` | Logic with no `chrome.*` calls (except `chromeStore.js`): code parsing, API client, errors, destinations, saving |
| `src/background.js` | Service worker: menus, shortcut, badge, messages. All saves run here |
| `src/popup/`, `src/options/` | The two pages |
| `test/` | `node --test` tests |

The server side is `/api/browser-extension`. Requests carry `Authorization: Bearer <token>`
and never cookies.

After changing a file, click the reload arrow on `chrome://extensions`. Strings follow the
[Voice and Tone guide](../docs/guides/VOICE_AND_TONE.md).

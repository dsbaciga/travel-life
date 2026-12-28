import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));

test('asks for no more than it needs', () => {
  assert.deepEqual(manifest.permissions, ['storage', 'activeTab', 'contextMenus']);
  assert.deepEqual(manifest.optional_host_permissions, ['http://*/*', 'https://*/*']);
  for (const key of ['host_permissions', 'content_scripts', 'externally_connectable', 'content_security_policy']) {
    assert.equal(manifest[key], undefined, key);
  }
});

test('requires a Chrome with promise-based context menus', () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.minimum_chrome_version, '123');
});

test('points only at files that exist', () => {
  const files = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
  ];
  for (const file of files) assert.ok(existsSync(new URL(file, root)), file);
  assert.equal(manifest.background.type, 'module');
  assert.ok(manifest.commands['save-page']);
});

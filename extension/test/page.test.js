import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkUrl, clipTitle, hostOf } from '../src/lib/page.js';

test('accepts web pages only', () => {
  assert.equal(checkUrl('https://example.com/a').ok, true);
  assert.equal(checkUrl('http://localhost:8080/').ok, true);
  for (const url of [
    undefined,
    '',
    'chrome://extensions',
    'file:///C:/notes.txt',
    'about:blank',
    'chrome-extension://abc/page.html',
    'https://chromewebstore.google.com/detail/x',
    'https://chrome.google.com/webstore/detail/x',
  ]) {
    assert.equal(checkUrl(url).ok, false, String(url));
  }
});

test('refuses an address longer than the server takes', () => {
  assert.equal(checkUrl(`https://example.com/${'a'.repeat(2100)}`).ok, false);
});

test('tidies titles and hosts', () => {
  assert.equal(clipTitle('  Hello  '), 'Hello');
  assert.equal(clipTitle('   '), undefined);
  assert.equal(clipTitle('x'.repeat(1200)).length, 1000);
  assert.equal(hostOf('https://www.example.com/a'), 'example.com');
  assert.equal(hostOf('nonsense'), '');
});

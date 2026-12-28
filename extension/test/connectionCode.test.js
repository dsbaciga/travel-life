import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseConnectionCode, permissionPattern } from '../src/lib/connectionCode.js';
import { TOKEN } from './helpers.js';

test('reads the server and token from a code', () => {
  assert.deepEqual(parseConnectionCode(`  https://travel.example#${TOKEN}\n`), {
    origin: 'https://travel.example',
    token: TOKEN,
    permission: 'https://travel.example/*',
  });
});

test('keeps the port in the origin but not in the permission', () => {
  const code = parseConnectionCode(`http://192.168.1.5:5000/#${TOKEN}`);
  assert.equal(code.origin, 'http://192.168.1.5:5000');
  assert.equal(code.permission, 'http://192.168.1.5/*');
  assert.equal(permissionPattern('http://localhost:3000'), 'http://localhost/*');
});

test('rejects anything that is not a code', () => {
  for (const input of [
    '',
    'https://travel.example',
    TOKEN,
    `travel.example#${TOKEN}`,
    `ftp://travel.example#${TOKEN}`,
    `javascript:alert(1)#${TOKEN}`,
    `https://user:pw@travel.example#${TOKEN}`,
    `https://travel.example/app#${TOKEN}`,
    `https://travel.example?x=1#${TOKEN}`,
    'https://travel.example#tlx_1234',
    `https://travel.example#${TOKEN}#more`,
  ]) {
    assert.equal(parseConnectionCode(input), null, input);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const html = readFileSync(new URL('../prototype/index.html', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../prototype/service-worker.js', import.meta.url), 'utf8');
const manifest = JSON.parse(readFileSync(new URL('../prototype/manifest.webmanifest', import.meta.url), 'utf8'));

test('PWA manifest declares a standalone installable app shell', () => {
  assert.equal(manifest.name.startsWith('Trakarta'), true);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.lang, 'id-ID');
  assert.ok(manifest.icons.some(icon => icon.src === './icons/icon.svg'));
});

test('prototype links manifest and theme metadata', () => {
  assert.match(html, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html, /name="theme-color"/);
  assert.match(html, /id="installApp"/);
  assert.match(html, /id="offlineBanner"/);
});

test('service worker caches only the app shell and never external or non-GET requests', () => {
  assert.match(worker, /cache\.addAll\(APP_SHELL\)/);
  assert.match(worker, /request\.method !== 'GET'/);
  assert.match(worker, /url\.origin !== self\.location\.origin/);
  assert.doesNotMatch(worker, /cache\.put\(request, response\.clone\(\)\).*json/s);
});

test('PWA assets exist', () => {
  assert.equal(existsSync(new URL('../prototype/icons/icon.svg', import.meta.url)), true);
  assert.equal(existsSync(new URL('../prototype/service-worker.js', import.meta.url)), true);
});

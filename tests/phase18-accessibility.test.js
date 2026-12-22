import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../prototype/index.html', import.meta.url), 'utf8');

test('prototype declares language, main landmark, skip link and map description', () => {
  assert.match(html, /<html lang="id">/);
  assert.match(html, /class="skip-link" href="#main-content"/);
  assert.match(html, /<main class="app" id="main-content">/);
  assert.match(html, /aria-labelledby="mapTitle mapDesc"/);
});

test('primary controls meet 44px target size and expose visible keyboard focus', () => {
  assert.match(html, /\.btn\{[^}]*min-height:44px/);
  assert.match(html, /\.btn\{[^}]*min-width:44px/);
  assert.match(html, /:focus-visible[^}]*outline:3px/);
});

test('status and report updates have live regions', () => {
  assert.match(html, /id="journeyMessage" role="status" aria-live="polite"/);
  assert.match(html, /id="reportFeedback" role="status" aria-live="polite"/);
  assert.match(html, /id="reportHistory" class="report-history" aria-live="polite"/);
});

test('reduced motion and forced-colors accommodations remain present', () => {
  assert.match(html, /prefers-reduced-motion:reduce/);
  assert.match(html, /forced-colors:active/);
});

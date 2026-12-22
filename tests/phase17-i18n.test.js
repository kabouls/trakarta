import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOCALE, MESSAGES, SUPPORTED_LOCALES, translate } from '../src/i18n.js';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../prototype/index.html', import.meta.url), 'utf8');

test('Indonesian is the default and Indonesian/English are supported', () => {
  assert.equal(DEFAULT_LOCALE, 'id');
  assert.deepEqual(SUPPORTED_LOCALES, ['id','en']);
  assert.ok(MESSAGES.id.journeyHeading);
  assert.ok(MESSAGES.en.journeyHeading);
});

test('translation falls back safely for unsupported locale and unknown key', () => {
  assert.equal(translate('fr','journeyHeading'), MESSAGES.id.journeyHeading);
  assert.equal(translate('en','unknownKey'), 'unknownKey');
});

test('prototype has an accessible language selector and updates document language', () => {
  assert.match(html, /id="languageSelect"/);
  assert.match(html, /document\.documentElement\.lang=selected/);
  assert.match(html, /querySelectorAll\('\[data-lang\]'\)/);
  assert.match(html, /value="en">EN/);
});

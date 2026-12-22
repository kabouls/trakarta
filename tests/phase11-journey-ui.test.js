import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'prototype/index.html'), 'utf8');

test('prototype exposes a manual journey flow without GPS permission', () => {
  for (const id of ['journeyOrigin','journeyDestination','journeyStart','journeyBoard','journeyArrive','journeyCancel','journeyMessage']) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  }
  assert.match(html, /No GPS required/);
  assert.match(html, /does not request location access/);
  assert.doesNotMatch(html, /navigator\.geolocation/);
});

test('journey UI requires origin and destination and distinct stations', () => {
  assert.match(html, /if\(!origin\|\|!destination\)/);
  assert.match(html, /if\(origin===destination\)/);
});

test('boarding and arrival are explicit user confirmations', () => {
  assert.match(html, /Confirm boarding/);
  assert.match(html, /Confirm arrival/);
  assert.match(html, /user declaration, not GPS evidence/);
  assert.match(html, /does not verify physical presence/);
});

test('journey session is not silently persisted', () => {
  assert.match(html, /session is not saved after closing or refreshing/);
  assert.doesNotMatch(html, /localStorage|sessionStorage/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const text = fs.readFileSync(path.join(root, 'data/source-register.csv'), 'utf8');

test('source register retains the Phase 10 official sources', () => {
  for (const id of ['SRC-015', 'SRC-016', 'SRC-017', 'SRC-018']) {
    assert.ok(text.includes(id), `missing ${id}`);
  }
  assert.ok(text.includes('https://djka.kemenhub.go.id/'));
  assert.ok(text.includes('https://www.kai.id/'));
});

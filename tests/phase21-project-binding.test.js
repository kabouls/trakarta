import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(p, 'utf8');

test('Supabase CLI config is bound to the owner-provided project reference', () => {
  assert.match(read('supabase/config.toml'), /project_id\s*=\s*"cudczqsjgxtsoyuxapni"/);
});

test('environment example records only the project URL and a publishable-key placeholder', () => {
  const env = read('.env.example');
  assert.match(env, /VITE_SUPABASE_URL=https:\/\/cudczqsjgxtsoyuxapni\.supabase\.co/);
  assert.match(env, /VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(env, /service_role\s*=\s*[^\n]+/i);
  assert.doesNotMatch(env, /postgres(?:ql)?:\/\/[^\s]+/i);
});

test('hosted migration gate remains closed until baseline and RLS are tested', () => {
  const doc = read('docs/PHASE_0_21_PROJECT_BINDING_AND_MIGRATION_GATE.md');
  assert.match(doc, /migration gate remains CLOSED/i);
  assert.match(doc, /No `supabase db push`/);
  assert.match(doc, /explicit owner approval/);
});

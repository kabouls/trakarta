import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('Supabase local config exists and targets the intended project scaffold', () => {
  const config = read('supabase/config.toml');
  assert.match(config, /project_id\s*=\s*"cudczqsjgxtsoyuxapni"/);
  assert.match(config, /major_version\s*=\s*17/);
  assert.match(config, /\[auth\]/);
  assert.match(config, /\[db\.migrations\]/);
});

test('environment example contains placeholders, never credentials', () => {
  const env = read('.env.example');
  assert.match(env, /VITE_SUPABASE_URL=https:\/\/cudczqsjgxtsoyuxapni\.supabase\.co/);
  assert.match(env, /VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY/);
  assert.doesNotMatch(env, /service_role\s*=\s*[^\n]+/i);
  assert.doesNotMatch(env, /postgres(?:ql)?:\/\/[^\s]+/i);
});

test('migration gate warns against deploying unresolved historical SQL', () => {
  const gate = read('supabase/migrations/README.md');
  assert.match(gate, /do not deploy yet/i);
  assert.match(gate, /incompatible journey models/i);
  assert.match(gate, /Do not run `supabase db push`/);
});

test('environment files are ignored except the example template', () => {
  const ignore = read('.gitignore');
  assert.match(ignore, /^\.env\.\*$/m);
  assert.match(ignore, /^!\.env\.example$/m);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../prototype/index.html', import.meta.url), 'utf8');

test('every simulated train references a real drawn route path', () => {
  const routeIds = new Set([...html.matchAll(/<path id="(route-[a-z]+)"/g)].map(match => match[1]));
  const trainRoutes = [...html.matchAll(/class="train-marker"[^>]*data-route="([^"]+)"/g)].map(match => match[1]);
  assert.equal(trainRoutes.length, 5);
  assert.match(html, /for\(let i=0;i<5;i\+\+\)/, 'each corridor expands into multiple illustrative train instances');
  assert.ok(trainRoutes.every(route => routeIds.has(route)));
});

test('route identity colors match the published KRL line color convention', () => {
  for (const [line, color] of Object.entries({
    bogor: '#e94b4b', cikarang: '#55a6e8', rangkas: '#59bd83',
    tangerang: '#b88755', priok: '#df83b8',
  })) {
    assert.match(html, new RegExp(`line-${line}\\{stroke:${color}\\}`));
    assert.match(html, new RegExp(`data-line="${line}"`));
  }
});

test('visual playback is frame-driven and uses the SVG track geometry', () => {
  assert.match(html, /requestAnimationFrame\(frame\)/);
  assert.match(html, /getPointAtLength\(length \* i \/ \(samples.length - 1\)\)/);
  assert.match(html, /pointAt\(route.samples,fraction\)/);
  assert.match(html, /getTotalLength\(\)/);
  assert.doesNotMatch(html, /setInterval\(/);
});

test('line filter includes all five displayed KRL corridors', () => {
  for (const value of ['bogor', 'cikarang', 'rangkas', 'tangerang', 'priok']) {
    assert.match(html, new RegExp(`<option value="${value}"`));
  }
});


test('train markers are selectable by pointer and keyboard and expose details', () => {
  assert.match(html, /setAttribute\('role','button'\)/);
  assert.match(html, /setAttribute\('tabindex','0'\)/);
  assert.match(html, /markersRoot.addEventListener\('click'/);
  assert.match(html, /markersRoot.addEventListener\('keydown'/);
  assert.match(html, /id="trainDetails"/);
  assert.match(html, /id="fleetList"/);
});

test('route selection filters the fleet and updates train positions', () => {
  assert.match(html, /lineFilter.addEventListener\('change'/);
  assert.match(html, /trains.filter\(t=>\(line==='all'\|\|t.line===line\)&&visibleAt\(t,simulationMinutes\)\)/);
  assert.match(html, /id="routeFleetTitle"/);
});

test('reduced DOM updates are used for underpowered devices', () => {
  assert.match(html, /samples = new Array\(161\)/);
  assert.match(html, /lastDetailsMinute/);
  assert.match(html, /document.hidden&&playing/);
  assert.match(html, /prefers-reduced-motion:reduce/);
});

test('community report UI scopes train and carriage reports to manually confirmed boarding', () => {
  assert.match(html, /id="condition"/);
  assert.match(html, /value="CARRIAGE_CROWD"/);
  assert.match(html, /activeJourney&&activeJourney.status==='ONBOARD'/);
  assert.match(html, /USER_DECLARATION/);
  assert.match(html, /MEMORY_ONLY/);
  assert.match(html, /20\*60000/);
  assert.match(html, /Tidak dikirim|tidak dikirim/i);
  assert.doesNotMatch(html, /navigator\.geolocation/);
});

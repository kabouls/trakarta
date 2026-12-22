import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
function csv(file){
 const lines=fs.readFileSync(path.join(root,file),'utf8').trim().split(/\r?\n/);
 const headers=lines.shift().split(',');
 return lines.map(line=>{const a=line.split(',');return Object.fromEntries(headers.map((h,i)=>[h,a[i]??'']));});
}
const source=csv('data/processed/gapeka_2026_kci_train_service_inventory.csv');
const catalogue=csv('data/processed/gapeka_2026_kci_service_catalogue.csv');
test('catalogue preserves every extracted Annex IV service row',()=>{
 assert.equal(catalogue.length,1040); assert.equal(catalogue.length,source.length);
 assert.equal(new Set(catalogue.map(x=>x.train_number)).size,1040);
});
test('catalogue preserves corridor and service class totals',()=>{
 const lines=Object.groupBy(catalogue,x=>x.line); const types=Object.groupBy(catalogue,x=>x.service_type);
 assert.deepEqual(Object.fromEntries(Object.entries(lines).map(([k,v])=>[k,v.length])),{Bogor:386,Cikarang:299,Rangkasbitung:206,Tangerang:124,Tanjungpriuk:25});
 assert.equal(types.REGULER.length,1016); assert.equal(types.FAKULTATIF.length,24);
});
test('duration handles midnight rollover and all time fields are valid',()=>{
 for(const x of catalogue){
  assert.match(x.departure_time_wib,/^([01]\d|2[0-3]):[0-5]\d$/);
  assert.match(x.arrival_time_wib,/^([01]\d|2[0-3]):[0-5]\d$/);
  assert.ok(Number(x.scheduled_duration_minutes)>=0 && Number(x.scheduled_duration_minutes)<1440);
 }
});
test('no intermediate stops are fabricated',()=>{
 assert.ok(catalogue.every(x=>x.stop_pattern_status==='ENDPOINTS_ONLY_INTERMEDIATE_STOPS_NOT_VERIFIED'));
 assert.ok(catalogue.every(x=>x.source_pdf_page && x.source_ordinal && x.route_code));
});
test('operational additions remain separate from the Annex IV baseline',()=>{
 const overlay=csv('data/processed/gapeka_2026_operational_adjustments.csv');
 assert.ok(!catalogue.some(x=>x.train_number==='5758'||x.train_number==='5750'));
 assert.ok(overlay.some(x=>x.train_number==='5758') && overlay.some(x=>x.train_number==='5750'));
});

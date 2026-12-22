import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
function readCsv(p){const a=fs.readFileSync(p,'utf8').trim().split(/\r?\n/);const h=a.shift().split(',');return a.map(l=>{const v=l.split(',');return Object.fromEntries(h.map((k,i)=>[k,v[i]??'']));});}
const rows=readCsv('data/processed/gapeka_2026_station_code_crosswalk.csv');
test('every route-code token has a crosswalk row',()=>{assert.equal(rows.length,19);assert.equal(new Set(rows.map(x=>x.station_code)).size,19);});
test('GTFS matches are not mislabeled as official confirmation',()=>{
 assert.ok(rows.filter(x=>x.validation_status==='GTFS_ID_NAME_CANDIDATE_ONLY').every(x=>!x.official_annex_i_evidence));
 assert.ok(rows.filter(x=>x.validation_status==='OFFICIAL_ANNEX_I_CODE_AND_NAME_CROSSCHECK').every(x=>x.official_annex_i_evidence));
});
test('candidate coordinates remain explicitly marked as non-production',()=>{
 assert.ok(fs.readFileSync('data/processed/gapeka_2026_station_code_crosswalk.csv','utf8').trim().split(/\r?\n/).slice(1).every(line=>line.endsWith('INTERNAL_CANDIDATE_ONLY_PENDING_SOURCE_RIGHTS_AND_FIELD_VALIDATION')));
});

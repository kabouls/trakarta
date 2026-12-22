#!/usr/bin/env python3
"""Crosswalk Annex IV route-code tokens to candidate GTFS station IDs; do not publish as authoritative."""
import csv,json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
cat=list(csv.DictReader((ROOT/'data/processed/gapeka_2026_kci_service_catalogue.csv').open(encoding='utf-8',newline='')))
stops={r['stop_id']:r for r in csv.DictReader((ROOT/'data/processed/gtfs_stops.csv').open(encoding='utf-8-sig',newline=''))}
# Official Annex I textual station-code labels observed in the DJKA diagram pages reviewed.
official={
 'JAKK':('Jakarta Kota','Annex I I-3A, p.19'), 'BOO':('Bogor','Annex I I-3A, p.19'),
 'BJD':('Bojonggede','Annex I I-3A, p.19'), 'DP':('Depok','Annex I I-3A, p.19'),
 'NMO':('Nambo','Annex I I-3A, p.19'), 'MRI':('Manggarai','Annex I I-3A, p.19'),
 'KPB':('Kampungbandan','Annex I I-3A, p.19'), 'AK':('Angke','Annex I I-3A, p.19'),
 'THB':('Tanahabang','Annex I I-3A, p.19'),
 'DU':('Duri','Annex I I-1B, p.8'), 'TNG':('Tangerang','Annex I I-1B, p.8'),
 'PRP':('Parungpanjang','Annex I I-1B, p.8'), 'TGS':('Tigaraksa','Annex I I-1B, p.8'),
 'RK':('Rangkasbitung','Annex I I-1B, p.8'), 'TPK':('Tanjungpriuk','Annex I I-2B, p.14'),
}
tokens=sorted({t for r in cat for t in r['route_code'].split('-')})
rows=[]
for code in tokens:
 s=stops.get(code)
 name=official.get(code,(s['stop_name'].title() if s else '', ''))[0]
 status='OFFICIAL_ANNEX_I_CODE_AND_NAME_CROSSCHECK' if code in official else ('GTFS_ID_NAME_CANDIDATE_ONLY' if s else 'UNMATCHED')
 rows.append({'station_code':code,'station_name':name,'official_annex_i_evidence':official.get(code,('', ''))[1],
  'gtfs_stop_id_match':bool(s),'gtfs_stop_name_candidate':s['stop_name'] if s else '',
  'gtfs_lat_candidate':s['stop_lat'] if s else '', 'gtfs_lon_candidate':s['stop_lon'] if s else '',
  'validation_status':status,'production_use':'INTERNAL_CANDIDATE_ONLY_PENDING_SOURCE_RIGHTS_AND_FIELD_VALIDATION'})
out=ROOT/'data/processed/gapeka_2026_station_code_crosswalk.csv'
with out.open('w',encoding='utf-8',newline='') as f:
 w=csv.DictWriter(f,fieldnames=rows[0].keys()); w.writeheader(); w.writerows(rows)
summary={'route_code_tokens':len(tokens),'gtfs_id_matches':sum(bool(r['gtfs_stop_id_match']) for r in rows),
 'official_annex_i_code_name_crosschecks':sum(r['validation_status']=='OFFICIAL_ANNEX_I_CODE_AND_NAME_CROSSCHECK' for r in rows),
 'gtfs_only_candidates':sum(r['validation_status']=='GTFS_ID_NAME_CANDIDATE_ONLY' for r in rows),
 'unmatched':sum(r['validation_status']=='UNMATCHED' for r in rows),
 'important_limit':'GTFS stop-name/coordinate matches are third-party feed candidates; archive contains no explicit redistribution license. Coordinates and names are not promoted to authoritative production station data.',
 'source':'Annex IV route-code tokens; DJKA GAPEKA 2026 Annex I textual diagram labels for the codes explicitly listed; local third-party GTFS stops for candidate cross-check.'}
(ROOT/'data/processed/gapeka_2026_station_code_crosswalk_summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False,indent=2))

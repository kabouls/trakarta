#!/usr/bin/env python3
"""Build a traceable KRL service catalogue from the extracted GAPEKA Annex IV inventory."""
import csv, json
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
src=ROOT/'data/processed/gapeka_2026_kci_train_service_inventory.csv'
out=ROOT/'data/processed/gapeka_2026_kci_service_catalogue.csv'
rows=list(csv.DictReader(src.open(encoding='utf-8-sig', newline='')))
fields=['service_id','train_number','line','service_type','service_name','origin_station_code','route_code','destination_station_code','direction_label','departure_time_wib','arrival_time_wib','scheduled_duration_minutes','distance_km','effective_date','source_pdf_page','source_ordinal','record_status','stop_pattern_status','provenance']
result=[]
for r in rows:
    parts=r['route_code'].split('-')
    origin=parts[0] if parts else ''
    destination=parts[-1] if parts else ''
    dep=r['departure_time']; arr=r['arrival_time']
    def mins(t):
        h,m=map(int,t.split(':')); return h*60+m
    duration=(mins(arr)-mins(dep))%1440
    result.append({
      'service_id':f"GAPEKA-2026-{r['train_number']}-{r['service_identity_number']}",
      'train_number':r['train_number'],'line':r['route_name'],'service_type':r['service_type'],
      'service_name':r['service_name'],'origin_station_code':origin,'route_code':r['route_code'],
      'destination_station_code':destination,'direction_label':f'{origin} → {destination}',
      'departure_time_wib':dep,'arrival_time_wib':arr,'scheduled_duration_minutes':duration,
      'distance_km':r['distance_km'],'effective_date':r['effective_date'],
      'source_pdf_page':r['source_pdf_page'],'source_ordinal':r['source_ordinal'],
      'record_status':'ANNEX_IV_EXTRACTED_BASELINE',
      'stop_pattern_status':'ENDPOINTS_ONLY_INTERMEDIATE_STOPS_NOT_VERIFIED',
      'provenance':'DJKA KP-DJKA 116/2026 Annex IV; extracted DAOP 1 KCI inventory'
    })
with out.open('w',encoding='utf-8',newline='') as f:
    w=csv.DictWriter(f,fieldnames=fields); w.writeheader(); w.writerows(result)
from collections import Counter
summary={
 'source':'data/processed/gapeka_2026_kci_train_service_inventory.csv',
 'output':'data/processed/gapeka_2026_kci_service_catalogue.csv',
 'records':len(result),'by_line':dict(Counter(x['line'] for x in result)),
 'by_service_type':dict(Counter(x['service_type'] for x in result)),
 'effective_date':'2026-12-01','timezone':'Asia/Jakarta (WIB)',
 'limitations':['Extracted 1,040 rows only; source heading declares 1,055 regular + 24 facultative (39 regular-row gap unresolved).','Route-code endpoints are preserved as codes; they are not expanded into station names without an authoritative code map.','No intermediate station stop times are generated.','Dated operational adjustments remain separate overlays.','Not a live timetable or live train-location feed.']
}
(ROOT/'data/processed/gapeka_2026_kci_service_catalogue_summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False,indent=2))

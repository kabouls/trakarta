#!/usr/bin/env python3
"""Extract Annex III trainset and per-car composition rows with provenance."""
import argparse,csv,re,subprocess,tempfile,json
from pathlib import Path
from collections import Counter
parser=argparse.ArgumentParser();parser.add_argument('--pdf',required=True);parser.add_argument('--output',default='data/processed');args=parser.parse_args()
out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
with tempfile.NamedTemporaryFile(suffix='.txt') as tmp:
 subprocess.run(['pdftotext','-f','1779','-l','1795','-layout',args.pdf,tmp.name],check=True)
 pages=Path(tmp.name).read_text(errors='replace').split('\f')
rx=re.compile(r'^\s*(\d+)\s+([A-Z]{2,4})\s+(\d+)\s+(\S+)\s+(8|10|12)\s+(VVVF|RHEOSTATIK)\s+(?:205JR|125CLI)?\s*(8|10|12)\s+([\d.]+)\s+(\d+)\s+(\d+)\s*$')
def cells(line):return [x.strip() for x in re.split(r'\s{2,}',line.strip()) if x.strip()]
trainsets=[];cars=[]
for pi,page in enumerate(pages):
 lines=page.splitlines()
 for i,line in enumerate(lines):
  m=rx.match(line)
  if not m:continue
  seq,depot,local,ts,sf,prop,sf2,weight,seated,standing=m.groups();sf=int(sf)
  before1=cells(lines[i-2]);before2=cells(lines[i-1]);after1=cells(lines[i+1]);after2=cells(lines[i+2])
  if not all(len(x)==sf for x in [before1,before2,after1,after2]):raise SystemExit(f'Carriage cell count mismatch: {ts}')
  trainsets.append({'source':'DJKA_KP_DJKA_116_2026_ANNEX_III','source_pdf_page':1779+pi,'depot_sequence_no':int(seq),'depot_code':depot,'depot_local_sequence_no':int(local),'trainset_id':ts,'series_code':re.match(r'[0-9]+[A-Z]+',ts).group(0),'formation_sf':sf,'propulsion':prop,'empty_weight_tonnes':int(weight.replace('.',''))/1000,'seated_capacity':int(seated),'standing_capacity':int(standing),'total_capacity':int(seated)+int(standing),'data_status':'OFFICIAL_DOCUMENT_SNAPSHOT'})
  for j in range(sf):cars.append({'source':'DJKA_KP_DJKA_116_2026_ANNEX_III','source_pdf_page':1779+pi,'trainset_id':ts,'depot_code':depot,'car_order':j+1,'car_label_raw':before1[j],'vehicle_technical_code':before2[j],'empty_weight_kg':int(after1[j]),'carriage_position_type':after2[j],'data_status':'OFFICIAL_DOCUMENT_SNAPSHOT'})
if len(trainsets)!=98 or len(cars)!=1008:raise SystemExit(f'Expected 98 trainsets and 1,008 cars; got {len(trainsets)} and {len(cars)}')
for name,data in [('gapeka_2026_trainsets_full.csv',trainsets),('gapeka_2026_carriages_full.csv',cars)]:
 with (out/name).open('w',newline='',encoding='utf-8') as f:w=csv.DictWriter(f,fieldnames=list(data[0]));w.writeheader();w.writerows(data)
d=Counter(c['vehicle_technical_code'] for c in cars)
summary={'trainsets':len(trainsets),'carriage_rows':len(cars),'distinct_vehicle_technical_codes':len(d),'duplicate_vehicle_code_groups':sum(1 for v in d.values() if v>1),'duplicate_vehicle_code_occurrences_beyond_first':sum(v-1 for v in d.values() if v>1),'caveat':'Repeated vehicle technical codes are preserved in trainset context; do not treat them as globally unique until source clarification.'}
(out/'gapeka_2026_carriage_extraction_summary.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps(summary,indent=2))

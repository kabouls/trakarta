#!/usr/bin/env python3
"""Extract the visible DAOP 1 Annex IV service table; preserve source provenance."""
import argparse, csv, json, re, subprocess, tempfile
from pathlib import Path
from collections import Counter

parser=argparse.ArgumentParser()
parser.add_argument('--pdf',required=True)
parser.add_argument('--output',default='data/processed')
args=parser.parse_args()
out=Path(args.output);out.mkdir(parents=True,exist_ok=True)
with tempfile.NamedTemporaryFile(suffix='.txt') as tmp:
    subprocess.run(['pdftotext','-f','1838','-l','1852','-layout',args.pdf,tmp.name],check=True)
    pages=Path(tmp.name).read_text(errors='replace').split('\f')
rx=re.compile(r'^\s*(\d+)\s+(\S+)\s+(REGULER|FAKULTATIF)\s+(.+?)\s+PT\. KCI\s+([\d,]+)\s+(\d+)\s+(\d{2}:\d{2})\s+(\d{2}:\d{2})\s+(\d{2}\.\d{2})\s*$')
prefix=re.compile(r'^(Commuter Line .+?)\s+(Commuter Line .+?)\s+(\d+)\s+([A-Z]{2,}(?:-[A-Z]{2,})+)$')
rows=[];active=False
for pi,page in enumerate(pages):
    for line in page.splitlines():
        if 'COMMUTER LINE DAOP 1 JAK' in line: active=True;continue
        if active and 'KELAS KERETA API' in line: active=False;break
        if not active:continue
        m=rx.match(line)
        if not m:continue
        ordinal,num,kind,desc,dist,rounded,dep,arr,duration=m.groups()
        p=prefix.match(' '.join(desc.split()))
        if not p: raise SystemExit(f'Unparsed DAOP 1 row: {line}')
        name,identity,identity_no,route=p.groups()
        rows.append({'source':'DJKA_KP_DJKA_116_2026_ANNEX_IV','source_pdf_page':1838+pi,'source_ordinal':int(ordinal),'train_number':num,'service_type':kind,'service_name':name,'service_identity':identity,'service_identity_number':identity_no,'route_name':name.replace('Commuter Line ','').strip(),'route_code':route,'operator':'PT. KCI','distance_km':int(dist.replace(',',''))/1000,'distance_rounded_km':int(rounded),'departure_time':dep,'arrival_time':arr,'duration_hh_mm':duration,'effective_date':'2026-12-01','data_status':'OFFICIAL_SCHEDULE'})
if len(rows)!=1040: raise SystemExit(f'Expected 1,040 visible DAOP 1 rows; extracted {len(rows)}. Investigate before replacing data.')
with (out/'gapeka_2026_daop1_services.csv').open('w',newline='',encoding='utf-8') as f:
    w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
c=Counter(r['service_type'] for r in rows)
summary={'source':'DJKA KP-DJKA 116 Tahun 2026 Annex IV','pdf_pages':'1838-1852','extracted_rows':len(rows),'extracted_regular':c['REGULER'],'extracted_facultative':c['FAKULTATIF'],'header_declared_regular':1055,'header_declared_facultative':24,'header_declared_total':1079,'unresolved_regular_row_variance':c['REGULER']-1055,'status':'PARTIAL_EXTRACTION_WITH_SOURCE_COUNT_DISCREPANCY'}
(out/'gapeka_2026_daop1_extraction_summary.json').write_text(json.dumps(summary,indent=2)+'\n')
print(json.dumps(summary,indent=2))

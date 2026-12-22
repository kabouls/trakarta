#!/usr/bin/env python3
"""Small static accessibility guardrail for the standalone prototype; not a WCAG certification."""
from html.parser import HTMLParser
from pathlib import Path

class Audit(HTMLParser):
    def __init__(self):
        super().__init__(); self.ids=set(); self.labels=set(); self.controls=[]; self.buttons=[]
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if 'id' in a: self.ids.add(a['id'])
        if tag=='label' and 'for' in a: self.labels.add(a['for'])
        if tag in ('input','select','textarea') and a.get('type') not in ('hidden',): self.controls.append((tag,a))
        if tag=='button': self.buttons.append(a)

html=Path(__file__).resolve().parents[1]/'prototype/index.html'
parser=Audit(); parser.feed(html.read_text())
errors=[]
for tag,a in parser.controls:
    ident=a.get('id')
    if not (a.get('aria-label') or a.get('aria-labelledby') or (ident and ident in parser.labels)):
        errors.append(f'{tag}#{ident or "(no id)"} has no explicit accessible name')
for i,a in enumerate(parser.buttons):
    if not (a.get('aria-label') or a.get('aria-labelledby') or a.get('id')):
        errors.append(f'button[{i}] has no stable id or accessible label')
if 'main-content' not in parser.ids: errors.append('main landmark target is missing')
if errors:
    print('\n'.join(errors)); raise SystemExit(1)
print(f'Accessibility static audit passed: {len(parser.controls)} labelled form controls, {len(parser.buttons)} buttons, main landmark present.')

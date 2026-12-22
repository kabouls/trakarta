# Phase 0.3 — Current status and user input gate

## Work completed without additional input

- Inspected the complete user-supplied 1,887-page DJKA KP-DJKA 116/2026 GAPEKA PDF.
- Extracted 98 trainset composition records and 1,008 carriage composition rows from Annex III.
- Extracted 1,040 visible DAOP 1 service rows from Annex IV.
- Recorded KAI's 4 December Bogor additions, 4 December Cikarang formation optimization, 7 December Cikarang relation extensions/SF12 rule, and 17 December CLI-225 eighth trainset announcement as separately dated source deltas.
- Created reproducible extraction scripts and tests.

## Input now required to claim a complete, publishable operational dataset

1. **39 missing regular service rows:** Annex IV DAOP 1 header declares 1,055 regular + 24 facultative services, but the visible table has 1,016 regular + 24 facultative numbered rows. Need a corrected KAI/KCI list or explicit confirmation that the heading count is erroneous.
2. **Repeated carriage technical codes:** 129 code groups repeat across trainset composition rows. Need confirmation whether overlapping/alternative consist compositions are intentional or whether the source list has corrections.
3. **Redistribution permission:** The GTFS archive contains no license terms. Public access to a feed does not establish permission to redistribute its contents. Need publisher/agency permission or an applicable license before public deployment of that dataset. Similar legal review is needed for public redistribution of extracted official data, despite the PDF being an official public document.

## Safe operating position until those inputs arrive

- Keep all extracted data in the project as source-attributed research data.
- Do not label the Annex IV export as a complete 1,079-row timetable.
- Do not create the 39 missing rows by inference.
- Do not use carriage technical code as a globally unique key.
- Do not map a trainset to a service without explicit assignment evidence.
- Do not redistribute the GTFS feed in a public production app without permission.
- Do not represent scheduled or interpolated positions as live GPS.

The user does not need to make another product decision. The remaining blockers require authoritative source confirmation and data-use rights.

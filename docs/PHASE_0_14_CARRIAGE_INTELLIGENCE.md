# Phase 0.14 — Per-carriage community intelligence core

## Delivered
- Added `summarizeCarriage()` with strict scope by scheduled train instance and carriage index.
- Train-level reports and reports for another carriage or trip are excluded.
- Contributors are deduplicated; only each contributor's latest active observation is used.
- Crowd level and qualitative seat availability are aggregated as separate dimensions.
- Crowd uses a median and exposes spread/conflict; seat observations preserve categorical disagreement.
- No report remains `unknown`, never “empty” or “low crowding”.
- Freshness labels: current (<10 minutes), aging (10–20 minutes), stale (>=20 minutes). Expired reports are excluded by the shared active-report filter.
- A single contributor is labelled `limited_sample`; no confidence percentage is fabricated.

## Scope and limitations
This is a deterministic domain helper and test suite, not a deployed community service. It does not create accounts, accept uploads, moderate reports, deduplicate identities across devices, or persist submissions. The database migrations remain starter SQL and have not been applied. A scheduled trip is not proof of physical trainset identity; carriage indices are only meaningful once a verified formation/numbering convention is known.

## Verification
Five focused tests cover unknown state, strict scoping, separate crowd/seat dimensions, deduplication/freshness, and invalid input. Full suite and GeoJSON validation are run as part of the release build.

# Phase 0.19 — Deployment readiness checklist

## Ready in repository
- [x] Standalone PWA app shell and manifest.
- [x] App-shell-only offline behavior with disclosure.
- [x] Provider-neutral PostgreSQL schema and additive journey/report migration.
- [x] Static source/data provenance and known data blockers recorded.
- [x] Cost-safe deployment principles documented.
- [x] Supabase Free vs Cloudflare D1 comparison documented.

## Blocked on owner / external dependency
- [ ] Owner creates/authorizes Supabase project and chooses account ownership.
- [ ] Owner approves Supabase Free limitations for private alpha.
- [ ] Owner authorizes static hosting provider/account.
- [ ] GTFS redistribution permission obtained.
- [ ] 39 GAPEKA regular rows discrepancy resolved by DJKA/KAI/KCI.
- [ ] OSM ODbL distribution review completed or alternative geometry source licensed.
- [ ] Official service stop patterns and track operational connectivity obtained.
- [ ] Privacy policy, terms, data retention and moderation policy approved.
- [ ] Manual assistive technology/device testing completed.

## Prohibited before blockers close
- Do not expose contribution endpoints publicly.
- Do not publish third-party timetable/geometry data without rights clearance.
- Do not claim real-time train positions or operational ETAs.
- Do not describe the prototype as a production transit service.

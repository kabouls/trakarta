# Roadmap and Acceptance Criteria

## Phase 0 — Feasibility
Deliverables: source audit, feed sample validation, current timetable comparison, route geometry coverage report, privacy/licensing review, architecture decision record.
Acceptance: at least one timetable source is legally and technically usable; otherwise product scope is revised before coding against it.

## Phase 1 — Transit foundation
Deliverables: station/line catalog, GTFS importer, feed versioning, timetable query, journey search, Indonesian/English localization foundation.
Acceptance: feed parses; references resolve; dates and service exceptions work; imported journeys can be spot-checked against operator publications.

## Phase 2 — Map and simulation
Deliverables: route geometry, schedule simulation, timeline controls, train detail.
Acceptance: all simulated markers are explicitly labelled; no unsupported marker is rendered; midnight and branch cases pass tests.

## Phase 3 — Community reports
Deliverables: guest browsing and authenticated contribution, Active Journey lifecycle, explicit boarding confirmation, optional journey-scoped foreground GPS, contextual survey prompts, crowd/carriage/seat observations, confirmations, expiry, moderation.
Acceptance: stale reports disappear from current state; duplicate/spam controls work; provenance and timestamps are visible.

## Phase 4 — Decision support
Deliverables: crowd-aware journey comparison, skip-train recommendation, historical aggregation.
Acceptance: recommendations require adequate evidence and disclose trade-offs; no false precision.

## Phase 5 — Production
Deliverables: monitoring, backups, rate limits, offline/PWA cache, opt-in push and in-app notifications, bilingual QA, accessibility/security/privacy review, zero-cost-first deployment, quota handling, incident response.
Acceptance: operational runbook exists; data import failures are visible; backups are restorable; privacy and map attribution are correct.

## Suggested sequencing
Do not start Phase 2 until Phase 1 has a validated current timetable and usable track geometry. Do not start skip-train recommendations until reports have enough volume and freshness to be useful.


## Approved decision-driven workstreams
### Phase 0A — Product and privacy contract
- Finalize guest/account permissions, Active Journey lifecycle, explicit boarding declaration, optional foreground GPS consent, anonymous public identity, bilingual localization, and no-auto-billing policy.
- Acceptance: all journey flows work without GPS; no location collection before explicit start and consent; no public identity disclosure; no silent billing upgrade.

### Phase 1A — Active Journey and survey foundation
- Add journey sessions, contextual dismissible survey prompts, report association evidence, and qualitative seat observations.
- Acceptance: GPS-denied reports work; uncertain trip association is not forced; journey end stops location collection; prompts are accessible and nonintrusive.

### Phase 2A — PWA and resilience
- Add installable PWA, offline cache, freshness states, in-app notification center, and opt-in Web Push where supported.
- Acceptance: previously loaded core read-only data opens offline; stale data is clearly identified; notifications are optional.

### Phase 5A — Zero-cost operations
- Select provider stack after current terms/limits review; configure quotas; disable automatic paid upgrades; test quota exhaustion and outages.
- Acceptance: no automatic charges; cached information remains available where possible; writes fail safely when quotas are exhausted.

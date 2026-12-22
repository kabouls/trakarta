# Implementation Backlog — Approved Decisions

## P0 — GPS-free journey tracking
- [x] Define Manual / No Location passenger flow and disclosures.
- [x] Add a tested schedule-matching and schedule-relative position core module.
- [x] Add a migration starter for manual station/boarding/arrival observations with event and server timestamps.
- [x] Add a prototype-level origin/destination, boarding, arrival, and cancel flow (Phase 0.11; in-memory only, no GPS/backend).
- [ ] Connect the matcher to a validated, current KRL timetable feed and test delay/cancellation cases.
- [x] Build a provenance-preserving KCI service catalogue from extracted GAPEKA Annex IV rows (Phase 0.12); intermediate stops remain explicitly unverified.
- [ ] Add rate-limited in-app/PWA arrival reminders with snooze/dismiss controls.
- [ ] Aggregate GPS-free observations with contributor deduplication, freshness, and disagreement disclosure.

## P0 — Product correctness and privacy
- [x] Add provider-neutral `journey_sessions`, `journey_events`, and explicit `boarding_confirmed_at` migration (Phase 0.16; not yet applied).
- [ ] Add journey-scoped location consent.
- [x] Add report-to-journey association, evidence type, idempotency key, seat availability, and carriage-scope constraints to the migration (Phase 0.16; production identity flow remains open).
- [ ] Define location retention/deletion; do not store raw GPS history by default.
- [ ] Ensure public browsing works without authentication.

## P1 — Community survey
- [x] Add contextual survey prompt eligibility policy, skip-safe limits (max three prompts per journey), and five-minute cooldown (Phase 0.15; automatic timed presentation remains disabled).
- [x] Add train crowd, carriage crowd, platform crowd, queue, disruption, and qualitative seat-observation categories to the local prototype (Phase 0.15).
- [x] Add explicit user-declaration evidence and 20-minute local expiry metadata (Phase 0.15); server-side freshness remains blocked on backend.
- [ ] Keep manual reports available with GPS disabled.

## P1.5 — Fleet and carriage intelligence
- [ ] Add physical `trainsets`, `car_units`, effective-dated formations, and trip-to-trainset assignments.
- [ ] Build a source registry with license/terms, coverage, cadence, and validation state.
- [ ] Add per-field provenance and freshness disclosures to train details, charts, and carriage tiles.
- [ ] Show verified formation length (SF8/SF10/SF12) and published trainset/serial identifiers only when sourced.
- [ ] Build a per-carriage crowd + qualitative seat availability breakdown with report count, distinct contributors, latest time, and conflict state.
- [ ] Ensure no-report is displayed as unknown, never as low crowding; never infer carriage crowd from train-level reports.
- [x] Add tests for stale/conflicting/sparse reports and unknown carriage state (Phase 0.14); [ ] test backend identity resolution after integration.

## P2 — PWA and localization
- [x] Add service worker and installable PWA manifest (Phase 0.13; app-shell cache only).
- [ ] Cache validated station/route catalogue, last-known timetable, and recently viewed journeys (blocked until redistributable/validated data is approved).
- [x] Display offline app-shell state; [ ] add source-specific last-updated timestamps when production feeds exist.
- [x] Add Indonesian/English dictionary and prototype language switch for primary surfaces (Phase 0.17); full-string coverage remains open.
- [ ] Add in-app notification center and opt-in Web Push where supported.

## P3 — Zero-cost deployment
- [ ] Compare Cloudflare D1 and Supabase Free for actual schema/query needs.
- [ ] Verify provider terms and free-tier quotas immediately before selection.
- [ ] Configure hard quotas and disable automatic paid upgrades.
- [ ] Test quota exhaustion and outage behavior.
- [ ] Document map tile strategy and attribution.
- [ ] Use free provider subdomain initially.

## P4 — Validation
- [ ] Test journey start/end/cancel with GPS denied.
- [ ] Test GPS revoked mid-journey and poor accuracy.
- [ ] Test parallel-road/station ambiguity.
- [ ] Test survey prompt limits and accessibility.
- [ ] Test offline cache freshness and stale warnings.
- [ ] Test language switching and guest-to-account contribution.


## P4 — Accessibility hardening (Phase 0.18)
- [x] Add static checks for accessible control names, language, landmarks, map description, live regions, and reduced-motion/forced-colors hooks.
- [x] Raise primary button and form-control targets to at least 44px.
- [ ] Complete screen-reader, keyboard-only, contrast, zoom/reflow, and mobile device testing before public launch.


## P5 — Deployment readiness (Phase 0.19)
- [x] Compare Supabase Free and Cloudflare Workers/D1 against the existing PostGIS model and cost constraints.
- [x] Document a provider recommendation, quota safety principles, and owner approval gates.
- [ ] Provision provider, apply migrations, configure RLS, and deploy only after owner approval.

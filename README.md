# Trakarta — Transit Jakarta

Trakarta (Transit Jakarta) is an independent public-transit information platform for KRL Jabodetabek, designed to be extensible to other transport modes.


## Project name and working directory

The project name is **Trakarta** (Transit Jakarta). On the primary Bazzite workstation, the intended working directory is:

```text
/home/bul/Documents/trakarta
```

Use this directory for future commands and project work. Do not use the old `krl-jakarta-live` or `~/Downloads/krl-jakarta-live` paths. If you extract a fresh ZIP, extract or move its project contents into `/home/bul/Documents/trakarta` and keep the existing folder structure (`db/`, `docs/`, `prototype/`, `src/`, and `tests/`).

### Run on Bazzite

```bash
cd /home/bul/Documents/trakarta
node --version
npm test
xdg-open prototype/index.html
```

Node.js 18 or newer is required for the test suite. The prototype is a standalone HTML file and does not need a build command or backend server.

## Data audit status

A KCI GTFS archive has been downloaded and structurally audited. See `docs/PHASE_0_DATA_AUDIT.md` and `docs/FEED_VALIDATION_REPORT.md`. The data is reference-only: weekday calendar coverage, missing route shapes, missing feed metadata, uncertain freshness versus GAPEKA 2026, and license status prevent production/live claims.

## Current status

This is a foundation package and interactive UI prototype, not a production transit-data service. The prototype uses clearly labelled illustrative data. It does not claim to show live KRL positions, official ETAs, or actual carriage occupancy.

## Included

- `docs/PRODUCT_REQUIREMENTS.md` — product scope and requirements
- `docs/DATA_SOURCE_AUDIT.md` — source inventory and validation status
- `docs/TECHNICAL_ARCHITECTURE.md` — proposed architecture
- `docs/DATA_MODEL.md` — entity model
- `docs/SIMULATION_SPEC.md` — schedule-based movement model
- `docs/COMMUNITY_INTELLIGENCE.md` — crowd-report model and trust rules
- `docs/MANUAL_NO_LOCATION_JOURNEY.md` — GPS-free station/time matching and arrival confirmation flow
- `docs/SMART_JOURNEY_DETECTION.md` — optional GPS and active-journey rules
- `docs/ROADMAP_AND_ACCEPTANCE.md` — phases and acceptance criteria
- `docs/RISKS_AND_OPEN_QUESTIONS.md` — limitations and decisions
- `db/schema.sql` — PostgreSQL/PostGIS starting schema
- `db/migrations/003_manual_no_location_journey.sql` — migration starter for GPS-free journey observations (not applied)
- `src/simulation.js` — schedule-based polyline movement engine
- `src/community.js` — crowd aggregation, expiry, and cautious boarding recommendation logic
- `src/manual-journey.js` — GPS-free journey state, schedule matching, and schedule-relative segment estimation
- `tests/core.test.js` and `tests/manual-journey.test.js` — automated tests for core logic and GPS-free journeys
- `docs/FEED_VALIDATION_REPORT.md` — preliminary GTFS feed validation
- `prototype/index.html` — standalone responsive UI prototype

## Run core tests

Requires Node.js 18+:

```bash
npm test
```

## Open the prototype

Open `prototype/index.html` in a modern browser. It has no build step and no external runtime dependency. Its route map is schematic and its train data is fictional demonstration data.

## Production blockers

1. Resolve the KCI GTFS freshness concern: the directory lists an upstream last-modified date of 2026-09-18 and no license, despite a Dec 2026 generated page. Inspect the archive and compare against post-GAPEKA schedules.
2. Obtain and validate current track geometry and station locations.
3. Determine whether any authorized public real-time vehicle-position feed exists.
4. Establish a hosting, database, map-tile, privacy, and moderation plan.

## Product principles

- Never label schedule interpolation as GPS/live tracking.
- Preserve source, timestamp, freshness, and confidence for every operational claim.
- Community reports are observations, not official operator statements.
- Do not publish precise user location or identify individual passengers.
- Never imply that a train or carriage is empty based on sparse reports.

## Train movement visual implementation

The prototype now places each train marker directly on its SVG route geometry and rotates it along the route tangent. Playback is driven by `requestAnimationFrame` with elapsed-time integration; it does not use `setInterval`. Static path lengths are cached, background-tab playback pauses, and reduced-motion preferences stop autoplay. Route identity colors follow the published KAI Commuter map convention: Bogor (red), Cikarang (blue), Rangkasbitung (green), Tangerang (orange/brown), and Tanjung Priok (pink). The current paths remain schematic examples; production requires verified geospatial track centerlines and timetable integration.

Run tests with:

```bash
npm test
```


## Prototype interaction and performance

The prototype includes an illustrative fleet of 25 train instances (five per displayed corridor) so route filtering and train selection can be exercised before a verified timetable feed is integrated. This is test data, not actual KRL service information.

- Select a corridor from the route selector to filter the map and fleet list to that corridor.
- Select a train marker on the map (pointer, Enter, or Space) to open its detail panel.
- Select a train from the fleet list to focus the corresponding map marker.
- Details include demo trip ID, corridor, origin/destination, approximate simulated station segment, illustrative crowd level, and trip progress.
- SVG path geometry is sampled once at startup; frame updates interpolate from the lookup table rather than repeatedly querying the SVG path.
- Playback uses requestAnimationFrame and adapts to 30fps on detected low-power / data-saving devices, otherwise targeting 60fps.
- Fleet/detail DOM updates are throttled to simulated-minute changes rather than rewritten on every animation frame.
- Playback pauses when the document is hidden and respects reduced-motion preferences.

These optimizations reduce avoidable work but do not constitute a measured performance guarantee on every device. Browser/device testing is still required.


## Approved product direction (2026-12-22)
Active Journey is user-started with explicit boarding confirmation; GPS is optional and limited to active journeys; contextual surveys plus manual reports; guest browsing and authenticated contribution; train/carriage/seat observations; opt-in PWA push and in-app notifications; offline cache; Indonesian and English; KRL first with multi-mode-ready architecture; anonymous public identity; Rp0-first hosting with no automatic paid upgrades. See `docs/PRODUCT_DECISIONS.md`.


## Fleet and carriage intelligence

See [`docs/FLEET_AND_CARRIAGE_INTELLIGENCE.md`](docs/FLEET_AND_CARRIAGE_INTELLIGENCE.md) for verified trainset/car identity, per-carriage community reports, source provenance, freshness, and mandatory uncertainty disclosures. The fleet registry and per-carriage UI are specified but not yet implemented in the prototype.


## Phase 0.2 — GAPEKA reconciliation

See `docs/PHASE_0_2_GAPEKA_RECONCILIATION.md` for official references, aggregate comparison, unresolved discrepancy, and next actions. Machine-readable outputs are in `data/processed/`.

## Phase 0.3 — Official findings and input required

See `docs/PHASE_0_3_OFFICIAL_FINDINGS_AND_INPUT_REQUIRED.md`. It records the dated KAI operational adjustments after GAPEKA 2026 and identifies the exact official GAPEKA appendices needed before trip-level reconciliation can be completed.


## Phase 0.3 — Full GAPEKA PDF inspected

The complete user-provided 1,887-page DJKA KP-DJKA 116/2026 PDF contains Annexes I–IV. See `docs/PHASE_0_3_FULL_GAPEKA_INSPECTION.md` and machine-readable outputs under `data/processed/`. The PDF itself is not bundled in the project archive; retain the original source separately.

## Official GAPEKA data artifacts (December 2026)

The repository now includes provenance-tagged extracts from the user-provided DJKA KP-DJKA 116/2026 GAPEKA PDF:

- `data/processed/gapeka_2026_daop1_services.csv` — 1,040 visible DAOP 1 Annex IV service rows. The printed header declares 1,079; a 39-row discrepancy remains unresolved and is documented.
- `data/processed/gapeka_2026_trainsets_full.csv` — 98 Annex III trainset composition rows.
- `data/processed/gapeka_2026_carriages_full.csv` — 1,008 carriage composition rows, preserving trainset context. Some technical codes repeat across composition rows; they are not globally unique IDs.
- `data/processed/gapeka_2026_operational_adjustments.csv` — dated KAI operational changes from 4 and 7 December, kept separate from the base GAPEKA timetable.
- `data/processed/gapeka_2026_gtfs_trip_crosswalk.csv` — exact trip-ID candidate matches only; not a validated full crosswalk.

See `docs/PHASE_0_3_FULL_GAPEKA_INSPECTION.md` before using these data in the app. No live train-position feed is included.


## Phase 0.4 — GAPEKA / GTFS segment reconciliation

The latest analysis compares the ordered GAPEKA route-code segment and endpoint times against GTFS stop times for 1 December 2026. See `docs/PHASE_0_4_GTFS_SEGMENT_RECONCILIATION.md`. The candidate output is explicitly not a verified train identity crosswalk; compound Cikarang route codes remain unresolved for composite matching.


## Phase 0.9 — integrated data foundation

Geospatial candidate layers from Phases 1–8 are now consolidated under `data/geospatial/` with checksums. Research route sequences and graph reconciliation reports are under `data/research/`. Run `npm test` and `npm run validate:geo` before consuming these assets. Passing structural checks does not establish operational correctness.


## Phase 0.10 — KCI operational inventory

The DAOP 1 Annex IV extraction is now available as a KCI-only train inventory and route-pattern summary. Post-GAPEKA operational changes remain in a dated overlay audit. See `docs/PHASE_0_10_KCI_OPERATIONAL_INVENTORY.md`.


## Phase 0.11 — GPS-free Active Journey UI

The standalone prototype now includes a manual journey flow with explicit boarding and arrival confirmations. It does not request GPS, persist journey data, or connect to a backend. See `docs/PHASE_0_11_GPS_FREE_ACTIVE_JOURNEY_UI.md`.


## Phase 0.13 — Installable offline shell

The prototype now includes a PWA manifest, vector icon, service worker, install prompt (when supported), and an offline status notice. The service worker caches only the static app shell. It does **not** cache timetable feeds, crowd reports, map tiles, or live train information. Offline availability therefore means the prototype UI can reopen after a successful online visit; it does not mean the transit data is current or available offline. See `docs/PHASE_0_13_PWA_OFFLINE_SHELL.md`.


## Phase 0.14 — Per-carriage intelligence core

`src/carriage-intelligence.js` summarizes scoped, time-bounded community observations for an individual carriage. It keeps crowd and seat observations separate, deduplicates contributors, exposes disagreement/freshness, and treats no report as unknown. This is a tested domain helper only; no community backend or verified trip-to-trainset assignment exists yet. See `docs/PHASE_0_14_CARRIAGE_INTELLIGENCE.md`.


## Latest prototype workflow (Phase 0.15)

The community report composer now supports scoped train, carriage, platform, queue, and disruption observations. Carriage reports require an active journey with a manual boarding confirmation. Prototype reports remain in page memory only and are not uploaded or shared. See `docs/PHASE_0_15_COMMUNITY_REPORT_WORKFLOW.md`.


## Backend data contract (Phase 0.16)

An additive PostgreSQL migration defines explicit journey sessions/events and stronger community-report integrity constraints. It has not been applied to a live database; authentication/RLS policies remain provider-dependent. See `docs/PHASE_0_16_BACKEND_SCHEMA_INTEGRITY.md`.


## Bilingual foundation (Phase 0.17)

The prototype supports an Indonesian/English switch for primary map, journey, report, and integrity surfaces. Indonesian is the default; full translation coverage is still in progress. See `docs/PHASE_0_17_BILINGUAL_FOUNDATION.md`.


## Accessibility guardrails (Phase 0.18)

The prototype includes a static accessibility audit (`npm run audit:a11y`), 44px minimum primary control targets, visible keyboard focus, live regions, skip navigation, reduced-motion, and forced-colors hooks. These are guardrails, not WCAG certification; manual assistive-technology and contrast testing remain required.


## Deployment readiness (Phase 0.19)

Supabase Free is the recommended private-alpha backend because the current data model depends on PostgreSQL/PostGIS. The provider comparison, current quotas, limitations, and required owner approvals are documented in `docs/PHASE_0_19_DEPLOYMENT_PROVIDER_EVALUATION.md`. No account, database, or deployment has been created.

## Supabase private-alpha setup

Supabase Free is the selected backend provider. The local scaffold is in `supabase/` and `.env.example`.

**Important:** the existing historical SQL files are not yet a deployable migration chain. See `supabase/migrations/README.md`. Do not run `supabase db push` against a hosted project until the canonical migration and RLS policies have been reviewed and replay-tested locally.

## Supabase private alpha
The Supabase project reference is bound locally (`cudczqsjgxtsoyuxapni`). The hosted project is reported Healthy and has no migrations yet. **Do not run `supabase db push`**: historical SQL still contains incompatible journey models. See `docs/PHASE_0_21_PROJECT_BINDING_AND_MIGRATION_GATE.md`.

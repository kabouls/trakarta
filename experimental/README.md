# Trakarta Vector-First Proof-of-Concept — Bogor Corridor

This is a sandbox/rewrite branch for the Trakarta KRL map. It replaces the previous custom-Canvas deep-zoom overlay with a vector-first architecture built on MapLibre GL.

**Scope: one corridor only** — Bogor line, Jakarta Kota → Manggarai → Bogor.

---

## Architecture

```text
src/
  main.ts              – app entry: data loading, map init, simulation loop, UI wiring
  map/
    map.ts             – MapLibre map setup, source registration
    layers.ts          – vector layer definitions (track casing, track, arrows, stations, train marker)
  data/
    types.ts           – shared TypeScript interfaces
    assets.ts          – fetch static corridor/station/trip assets
  schedule/
    simulation.ts      – schedule-to-position interpolation along a LineString
  lib/
    geo.ts             – haversine, line interpolation, time helpers
    i18n.ts            – Indonesian / English strings
  ui/
    panel.ts           – collapsible trip panel, play/pause, time scrub, speed, locale toggle
  style.css            – app styles, reduced-motion support, accessible focus
public/data/
  bogor-corridor.geojson  – merged LineString for the Bogor corridor
  bogor-stations.geojson  – station points for the demo trip
  demo-trip.json          – one active GTFS trip with parsed stop times
scripts/
  build-corridor.mjs      – regenerates the static assets from the main Trakarta repo
```

## UI framework choice

**Vanilla TypeScript / no framework.**

For a single-corridor proof-of-concept the extra bundle size and abstraction of Solid/Svelte/Vue/Lit is not justified. The panel is a small class that manipulates its own DOM. If the panel grows into a multi-view app, migrating to a lightweight framework is straightforward.

## Data pipeline

`scripts/build-corridor.mjs` reads from the main repo (read-only):

- `data/geospatial/gapeka2026_corridor_path_candidates_phase8.geojson`
- `data/processed/gtfs_schedule_snapshot.json`

It produces:

- `public/data/bogor-corridor.geojson` — merged `LineString` from the phase-8 Bogor segments. Gaps between segments are filled with straight-line interpolation and labelled as candidate/schematic.
- `public/data/bogor-stations.geojson` — station `Point`s for the selected trip.
- `public/data/demo-trip.json` — trip **1152** (Bogor line, Jakarta Kota → Bogor, 05:28–06:54) with `arrivalSeconds` / `departureSeconds`.

Run the pipeline with:

```bash
npm run data:build
```

## Run / test

```bash
# Install
npm install

# Generate assets from main repo data
npm run data:build

# Start dev server (http://localhost:5173)
npm run dev

# Build for production
npm run build

# Run tests
npm test
```

## Features

- MapLibre vector sources/layers for the corridor track, station markers, and train marker.
- Track styled with route color, dark casing, and directional arrows.
- Selected-track highlight layer (currently toggled by the same data; future work can link it to corridor selection).
- Station markers and labels appear at high zoom.
- Schedule simulation: train marker moves along the merged track according to GTFS stop times.
- Play/pause, time scrub (range input), and speed selector (0.5×–20×).
- Bilingual ID/EN toggle.
- `prefers-reduced-motion` respected: autoplay is disabled and animations are avoided.
- Accessible labels, focus-visible outlines, and keyboard-targetable controls.

## Tests

- `tests/geo.test.ts` — haversine, line interpolation, length, time formatting.
- `tests/simulation.test.ts` — schedule-based position states.
- `tests/assets.test.ts` — generated GeoJSON/JSON assets exist and are structurally valid.

Run with `npm test`.

## Known limitations

1. **Single corridor only.** All other KRL lines are out of scope for this POC.
2. **Merged track is schematic.** The phase-8 path has gaps; straight-line interpolation fills them. The result is labelled `CANDIDATE_NOT_OPERATIONALLY_VERIFIED`.
3. **No verified platform points.** Station locations use GTFS stop coordinates.
4. **Static GTFS snapshot only.** No real-time feed; the UI clearly labels the output as `SCHEDULE SIMULATION` / `SIMULASI JADWAL`.
5. **Single demo trip.** Only trip 1152 is simulated. Extending to all trips on the corridor is the next step.
6. **No train rotation smoothing.** Heading is currently set to 0°; a follow-up can compute bearing from successive positions.

## Scaling to all corridors

The next agent should:

1. Extend `scripts/build-corridor.mjs` to emit one merged LineString per corridor and a trips file per corridor/route.
2. Replace the single-trip JSON with a schedule index (e.g. `trips/{routeId}.json`) and load the active trip(s) for the current time.
3. Add a corridor selector to the UI; when the user selects a corridor, swap the GeoJSON sources and re-center the map.
4. Reuse `src/schedule/simulation.ts` for each active trip; keep one train marker per active trip or cluster them.
5. Use `lineMetrics: true` and MapLibre expressions to support per-segment highlighting (e.g. selected track, disruption zone).
6. Evaluate a vector basemap (Positron / OpenMapTiles) for full vector-first rendering; keep OSM raster as a reliable fallback.
7. Add unit tests for multi-corridor asset generation and multi-trip simulation.

## No interference with main repo

All work happens under `C:\Users\iputr\Documents\trakarta-experimental`. The main Trakarta repo at `C:\Users\iputr\Documents\trakarta` is only read by `scripts/build-corridor.mjs`.

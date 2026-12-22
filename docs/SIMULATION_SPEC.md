# Schedule Simulation Specification

## Objective
Visualize where a scheduled trip is expected to be at a selected time, using timetable stop times and validated railway geometry. This is a schedule-faithful visualization, not a real-time tracker.

## Inputs
- Active feed version.
- Service date and calendar exceptions.
- Trip stop sequence.
- Arrival/departure times.
- Station coordinates.
- Ordered track geometry for the trip's route and direction.

## Algorithm outline
1. Resolve whether the trip operates on the selected service date.
2. Normalize GTFS times, including values beyond 24:00, against the service date.
3. Find the interval containing the selected timestamp.
4. If timestamp is before first departure or after final arrival, mark trip not active.
5. During station dwell, keep the marker at the station/track-snapped platform coordinate.
6. Between stops, interpolate by distance along the selected track polyline, not straight-line latitude/longitude.
7. If route geometry is missing or ambiguous, do not invent a path; show the trip in a timetable list without a moving marker.
8. Preserve `SIMULATED` source and source feed version in every generated position.

## Edge cases
- GTFS times greater than 24:00.
- Service calendar exceptions and holidays.
- Midnight crossings.
- Loop/branch routes and direction-specific geometry.
- Missing or duplicate stop sequence values.
- Non-monotonic stop times.
- Dwell time and skipped stops.
- Cancelled/changed service not represented in static GTFS.
- Timezone must be Asia/Jakarta.

## UI requirements
- Persistent `SCHEDULE SIMULATION` badge.
- Show timetable effective date and last feed retrieval.
- Timeline supports play/pause and speed control.
- Clicking a marker reveals trip, previous stop, next stop, scheduled times, and data provenance.
- Never use the words GPS, live location, or real-time for simulated positions.

## Validation
- All generated points lie on or within a configured tolerance of the intended route geometry.
- Simulated station arrival/departure matches imported stop times.
- Service date and midnight behavior tested.
- No marker shown for inactive/cancelled/invalid trips.


## Visual train motion and route identity (prototype implementation)

The interactive prototype renders each train as an SVG group positioned from the route's own SVG path geometry using `getPointAtLength()` and its local tangent. A marker therefore follows the displayed path rather than interpolating between unrelated screen coordinates. Its heading is derived from the path tangent. Route path lengths are cached once at initialization. Playback uses `requestAnimationFrame` and elapsed frame time (not `setInterval`) to avoid timer drift; frame deltas are capped and playback pauses when the page becomes hidden. The timeline remains directly scrubbable.

The prototype uses the commonly published KAI Commuter route-map color identities: Bogor red, Cikarang blue, Rangkasbitung green, Tangerang orange/brown, and Tanjung Priok pink. These colors identify service lines, not train fleet livery. The exact palette is an accessible UI approximation and should be checked against the latest official map asset before production. KCI's 2024 annual report includes the official network map and line color key: https://www.kci.id/files/download/annual_report/AR%20KCI%2019082024%20LR%20-%20LK%20under%2010MB.pdf (network map section).

**Important limitation:** the prototype route paths are still schematic illustrative geometry. The train markers are guaranteed to remain on those paths, but this does not mean those paths are geospatially accurate railway centerlines. Production must replace them with validated track geometry (e.g. reviewed OpenStreetMap-derived centerlines or another licensed source), split at junctions, and map each trip to the correct directional path.

For reduced-motion users, auto-play is stopped when the preference is enabled; manual timeline scrubbing remains available. Motion is rendered at the browser animation-frame cadence and does not use CSS transition interpolation, avoiding a second competing animation system.

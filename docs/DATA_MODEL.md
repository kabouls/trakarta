# Data Model

## Core entities

- `feed_versions`: source, retrieval timestamp, effective dates, checksum, validation state.
- `agencies`: transit operator.
- `stations`: station ID, name, coordinates, timezone, accessibility metadata where verified.
- `lines`: public-facing service line.
- `routes`: direction/route variant and line association.
- `track_segments`: ordered line geometry and connectivity.
- `trips`: scheduled trip identity within a feed version.
- `stop_times`: ordered arrival/departure times per trip and stop.
- `train_instances`: an operational or simulated instance derived from a trip; not the same as a physical trainset.
- `train_positions`: observed or simulated position, source, timestamp, geometry reference.
- `service_alerts`: operator notices with valid time window and source.
- `community_reports`: crowd/platform/queue/incident observations.
- `carriage_reports`: carriage-level observation linked to a report and trip instance when known.
- `report_confirmations`: independent confirmations or disagreement.
- `users`: pseudonymous account identity and moderation state.
- `moderation_events`: append-only actions and rationale.
- `journey_station_observations`: user-declared station/boarding/intermediate/arrival events with observed time, server receipt time, selected/matched trip, feed version, schedule delta, and match state; no coordinates in manual mode.

## Important distinctions
- A GTFS `trip_id` is a scheduled journey, not necessarily a physical trainset identity.
- A train instance is one execution of a scheduled trip on a service date.
- A trainset/formation identity should only be added if reliably and lawfully sourced.
- Carriage numbers are relative to a verified formation and direction convention. If formation is unknown, accept `unknown` rather than guessing.
- Community crowd observations are time- and location-bound, not persistent truth.

## Fleet identity and provenance extension
- `trainsets`: physical trainset identity, series, operator, and source-backed attributes.
- `car_units`: physical cars with serial/vehicle number and position within a verified formation.
- `trainset_formations`: effective-dated formation length and ordering convention (e.g. SF8/SF10/SF12).
- `train_instance_assignments`: time-bounded mapping from a scheduled train instance to a physical trainset, with evidence and source. Never assume this mapping from `trip_id`.
- `data_sources`: registry of source owner, URL, terms/license, coverage, cadence, and validation status.
- `data_observations`: provenance metadata for imported/derived facts, including source reference, retrieval/observation time, verification state, and limitations.
- `community_reports` / carriage observations: source is COMMUNITY; retain distinct contributor and freshness information for aggregate display.

A physical car serial may be nullable. A missing serial must not be replaced by an invented identifier. A relative carriage index is not a physical serial number.

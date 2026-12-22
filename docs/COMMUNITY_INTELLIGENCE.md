# Community Intelligence Specification

## Report types
- `TRAIN_CROWD`: overall train crowd level.
- `CARRIAGE_CROWD`: crowd level for a specific carriage.
- `PLATFORM_CROWD`: platform crowd level.
- `QUEUE`: queue condition at a station/gate/platform.
- `SERVICE_OBSERVATION`: passenger-observed service condition; not an official alert.

## Crowd scale
1. `VERY_LOW`: spacious / many seats appear available.
2. `LOW`: relatively spacious.
3. `MODERATE`: normal occupancy.
4. `HIGH`: crowded; seating unlikely.
5. `VERY_HIGH`: very crowded; movement difficult.

Do not translate these subjective reports into exact passenger counts.

## Required report fields
- report type and category
- submitted timestamp (server-generated)
- station or segment
- trip instance when confidently identified
- carriage index only when formation convention is known
- optional short note
- pseudonymous user ID or anonymous abuse-control token
- moderation and expiry state

## Initial expiry policy (tunable)
- Train/carriage crowd: 10 minutes.
- Platform/queue crowd: 15 minutes.
- Service observation: 30 minutes, unless it describes a continuing event and receives fresh confirmation.
- Expired reports remain in aggregate history but are excluded from current conditions.

## Confidence model
Use explainable evidence rather than a single opaque score. Candidate factors:
- report age
- number of distinct contributors
- agreement/disagreement between reports
- trip/station/segment match quality
- contributor reliability only after enough history exists

Early-stage policy: show labels such as `1 recent report`, `supported by 4 reports`, or `conflicting reports`. Avoid a precise percentage until calibrated against observed outcomes.

## Anti-abuse
- Rate limit per account/device/network with privacy safeguards.
- Duplicate detection by user, report type, trip, carriage, and time window.
- Confirmation is not the same as a new independent report.
- Detect suspicious bursts and coordinated voting.
- Provide report/flag and moderator review.
- Keep an audit trail; do not silently rewrite submitted observations.

## Skip-train recommendation
Only provide a recommendation when at least one alternative service is known and report freshness is adequate.

Compare:
- scheduled wait to board current service
- wait to next service
- scheduled arrival time at destination
- transfer implications
- current and next service crowd evidence
- confidence and sample size

Recommendation states:
- `BOARD`: current service appears reasonable.
- `WAIT`: a later service has materially better reported comfort and acceptable time cost.
- `NO_CLEAR_RECOMMENDATION`: evidence insufficient or alternatives unavailable.

Always explain the time/comfort trade-off. Do not infer carriage crowding from overall train crowding.


## Active Journey context (approved)
- A contributor may start an Active Journey by selecting origin, destination, and an available scheduled trip.
- A full Manual / No Location mode asks current station, destination, boarding confirmation, and arrival/alighting confirmation; intermediate station declarations are optional.
- Manual events store both user-observed time and server-received time, then match station/time to validated schedules. Ambiguous or absent matches remain ambiguous/unmatched.
- Schedule-relative position is derived evidence (`SCHEDULE_ESTIMATE`), not GPS, official live tracking, or proof of boarding.
- Boarding and arrival confirmations are explicit user declarations, not independently verified.
- Optional GPS is available only during the active journey and only after explicit permission in GPS mode. Manual mode makes no geolocation request.
- Contextual boarding, arrival, and crowd surveys are active-journey-only, dismissible, and rate-limited. Manual reports remain available.
- Aggregate independent, time-bounded observations to improve segment and crowd awareness for other users; deduplicate contributors and disclose disagreement and freshness.
- Associate a report with a trip only when supported; otherwise retain it as station/segment observation.
- Public identity is anonymous; internal pseudonymous IDs support moderation and reputation.
- Seat availability is a qualitative, time-bounded observation, never a guarantee.

See `SMART_JOURNEY_DETECTION.md` for complete flow and acceptance criteria.

## Per-carriage breakdown and mandatory provenance
- Provide a carriage-by-carriage view when the physical formation and numbering convention are known.
- Each carriage may have separate crowd and qualitative seat-availability observations.
- Never infer a carriage's crowd level from whole-train crowd level, and never infer “empty” from missing reports.
- Display distinct contributor count, report count, latest observation timestamp, freshness, and disagreement state.
- Community observations must be labelled “data komunitas / bukan data resmi” and “dapat tidak akurat”.
- If the carriage identity is not known, use a relative position only when the formation is verified; otherwise accept a general train-level report.
- Keep provenance per field/card: source type, source name, reference, submitted/retrieved time, observed/effective time, coverage, and verification state.
- Initial freshness: current <=10 minutes, aging 10–20 minutes, expired >20 minutes for carriage crowd/seat observations. Expired data is history only.
- No recent reports means “Belum ada laporan terbaru / kondisi belum diketahui”, never “sepi”.

See `FLEET_AND_CARRIAGE_INTELLIGENCE.md` for fleet identity, source hierarchy, disclosure examples, and acceptance criteria.

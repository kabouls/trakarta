# Product Requirements — KRL Jakarta Live

## Product vision
Help Jabodetabek commuters make better boarding and journey decisions by combining verified public timetable information, transparent train movement simulation, service notices, and time-bounded community observations.

## Target users
- Daily KRL commuters choosing departure times and routes.
- Occasional commuters unfamiliar with transfers and station layouts.
- Community contributors reporting crowding and service conditions.
- Researchers and civic technologists studying public transit patterns.

## Product principles
1. Accuracy over apparent real-time capability.
2. Every data point has provenance and freshness.
3. Official, scheduled, estimated, simulated, and community data are visibly distinct.
4. Public information is accessible without account creation; accounts are required only for contribution and personalization.
5. Reporting is quick, privacy-conscious, and abuse-resistant.
6. The initial product focuses on KRL Jabodetabek but the domain model can later support other modes.
7. Active journeys are user-initiated; GPS is optional and limited to an active journey.
8. Indonesian and English are supported from the initial release.
9. The initial deployment follows a Rp0-first policy with no automatic paid upgrades.

## MVP scope
### Network and station discovery
- Browse lines and stations.
- Search origin and destination.
- View station details and service notices.
- Show schedule-derived journeys when a validated timetable is available.

### Train movement visualization
- Animate schedule-based train instances along validated track geometry.
- Provide time slider, play/pause, playback speed, and selected-train detail.
- Label the mode as `SCHEDULE SIMULATION` unless actual authorized position data is connected.

### Journey planner
- Find candidate journeys from validated stop-time data.
- Show transfers, scheduled departure/arrival, and total scheduled duration.
- Do not promise a live ETA without a live data source.

### Active journey and community reports
- Guest users can browse without login; authenticated users can contribute.
- Users choose origin, destination, and a scheduled trip, then explicitly start an Active Journey.
- Users can choose a complete **Manual / No Location** mode: declare current station, destination, boarding, optional intermediate stations, and arrival/alighting.
- In manual mode, capture user-event time and server receipt time separately; match station + time to validated departures without forcing ambiguous matches.
- Derive schedule-relative train segment estimates from validated stop times and label them `SCHEDULE_ESTIMATE`, never GPS/live.
- Users can manually confirm boarding and arrival; these are self-declarations, not independent verification.
- Optional GPS is available only during an active journey and after explicit permission in GPS mode. Manual mode must never request geolocation.
- Show contextual, dismissible, rate-limited boarding/arrival and crowd survey prompts during active journeys, plus manual reporting.
- Report station/platform crowding, carriage crowding, and observed seat availability when the train and carriage can be identified.
- Report queues and observed disruptions.
- Confirm or flag recent reports and automatically expire old reports.
- Public contributor identity remains anonymous; internal pseudonymous reputation supports abuse prevention.

### Crowd-aware decision support
- Compare boarding now versus waiting for a later scheduled service.
- Show report count, age, and confidence.
- Explain the trade-off between comfort and arrival time.
- Do not issue a recommendation when evidence is too weak.

### Accounts, notifications, localization, and offline
- Public schedules, stations, routes, and journey search work without login.
- Login is required for reports, confirmations, saved commute preferences, and reputation.
- PWA push and in-app notifications are opt-in and configurable.
- Indonesian and English are supported from initial release.
- Cache last-known timetable, station catalogue, route catalogue, and recently viewed journeys; show freshness and never imply cached data is live.

## Out of scope for MVP
- Official train GPS tracking without an authorized feed.
- Internal signaling, dispatch, rolling-stock telemetry, or operator-only data.
- Guaranteed occupancy counts.
- Automatic identification of trainsets/carriages from imagery.
- Ticket sales, fare payment, or official operator account functions.
- Native iOS/Android applications.

## Core user stories
1. As a commuter, I can find the next scheduled service from my station.
2. As a commuter, I can inspect a route and see whether the map movement is simulated or live.
3. As a commuter, I can compare journey alternatives and transfers.
4. As a passenger, I can submit a crowd report tied to a station, time, and identifiable trip where possible.
5. As a passenger, I can see how recent and well-supported a crowd report is.
6. As a commuter, I can compare the expected time cost of skipping a crowded train.
7. As a moderator, I can remove abusive reports and inspect report history.

## MVP success measures
- Timetable import passes structural validation with no duplicate trip-stop keys.
- Every displayed journey can be traced to a source feed and feed version.
- Simulation positions remain on the selected track geometry within an agreed tolerance.
- Reports expire and are not presented as current after expiry.
- Crowd-aware recommendations are withheld when evidence is insufficient.
- No critical accessibility, privacy, or data-provenance defects remain at release.


## Approved product decisions
See `PRODUCT_DECISIONS.md` and `SMART_JOURNEY_DETECTION.md` for the approved interaction, privacy, account, language, offline, and reporting requirements.

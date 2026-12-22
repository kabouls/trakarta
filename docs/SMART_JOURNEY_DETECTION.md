# Smart Journey Detection & Passenger Context

## Goal
Associate community observations with a voluntarily started journey without covert tracking or claiming certainty the system cannot establish.

## Approved flows
### Optional GPS flow
1. User selects origin, destination, and a suggested scheduled trip (or starts a flexible journey).
2. User explicitly taps **Start journey**.
3. The app offers optional location permission for this active journey only. Declining GPS switches to the complete manual no-location flow; it does not block journey tracking or reports.
4. User separately confirms **I've boarded**. This is self-declaration, not independent proof.
5. During the active journey, the app may show contextual, dismissible, rate-limited crowd/seat survey prompts.
6. User explicitly confirms arrival/alighting; GPS must not silently end the journey.

### Manual no-location flow
1. User chooses **Use without location**; the app never requests geolocation permission in this mode.
2. Ask which station the user is currently at, then ask their destination. If already onboard between stations, ask for the last boarding station and approximate boarding time instead of guessing current station.
3. Ask whether the user has boarded; capture the boarding station separately when it differs from the current station. Capture event time and server receipt time separately.
4. Match the declared station + boarding time to validated scheduled departures. Ask the user to select among ambiguous candidates; preserve unmatched observations when there is no reliable match.
5. Estimate schedule-relative train segment from stop times, labelled `SCHEDULE_ESTIMATE` rather than GPS/live.
6. Near scheduled arrival, ask whether the user has reached the destination and alighted. This prompt is dismissible; never auto-end the journey.
7. User may add intermediate station confirmations and voluntary crowd/seat reports to improve community information.

Ending/cancelling either journey mode ends its collection and prompt lifecycle.
## Evidence labels
- `USER_DECLARED_ACTIVE`: journey started by user; no boarding confirmation.
- `USER_CONFIRMED_BOARDED`: user explicitly declared boarding.
- `LOCATION_SUPPORTED`: optional location observations are consistent with a broad station/segment context during the active journey.
- `TRIP_MATCH_SUPPORTED`: time, direction, selected trip, and available transit data are consistent.
- `UNCONFIRMED`: insufficient or conflicting evidence.

Do not show a numeric confidence percentage until calibrated against representative ground truth. Never call GPS proximity proof of being onboard.

## GPS behavior
- Request permission only after the user starts an Active Journey and sees a plain-language explanation.
- Initial web/PWA implementation uses foreground geolocation only; do not promise reliable background GPS.
- Collect minimum samples needed for broad station/segment context. Process locally where possible.
- Do not store raw location history by default. Store derived context only if necessary and covered by the privacy policy.
- GPS denial, poor accuracy, or browser limitations fall back to selected trip and manual station/segment context.
- Parallel roads/tracks and station proximity can cause false matches.

## Contextual survey
- Prompts appear only during an active journey, are dismissible, and never block navigation.
- Initial limit: at most one prompt per trip segment and no more than three per journey; tune after usability testing.
- Ask about overall crowd, carriage crowd, observed seat availability, and changes after a stop.
- Do not prompt while boarding, crossing tracks, or using stairs; defer to a safe stationary moment.

## Report association
Capture server timestamp, journey session (if any), trip instance (if known), route/direction, station or segment, carriage (only when formation numbering is known), report type/value, association method/evidence, expiry, and pseudonymous contributor ID. If trip identity is uncertain, keep the report at station/segment level.

## Privacy and acceptance criteria
- Active Journey is opt-in and visibly active.
- GPS is optional and limited to active journey.
- Persistent End Journey control and visible GPS state.
- No covert background tracking or public display of user location.
- A user can start, confirm boarding, end, and cancel without GPS.
- Denying/revoking GPS never breaks reports.
- Ending a journey stops location collection immediately.

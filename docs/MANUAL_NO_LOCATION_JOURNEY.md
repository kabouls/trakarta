# Manual Journey Tracking — GPS-free mode

## Product intent
Manual Journey Tracking is a complete alternative for people who decline location permission. It must not be framed as an inferior or broken mode. The user supplies station and journey events; the service uses the event timestamps, selected origin/destination, and a validated timetable to derive a *schedule-consistent estimate*.

## Passenger flow
1. User chooses **Use without location**. Do not request browser/device location permission at any point in this mode.
2. Ask: **“Sekarang kamu berada di stasiun mana?”** User selects a station and confirms. Store both the user's event time (`observed_at`) and server receipt time (`received_at`). If the user is already onboard between stations, ask for the last station where they boarded and the approximate boarding time; do not guess the current station.
3. Ask destination: **“Mau menuju stasiun mana?”** User selects the destination. Offer scheduled trip candidates from that origin to destination, but do not force a choice if the timetable is missing or ambiguous.
4. Ask: **“Sudah naik kereta?”** If yes, capture a separate boarding confirmation, boarding station (which may differ from the current station if the user started tracking mid-journey), and event timestamp. If no, allow the user to wait and check again. Never infer boarding merely because a train was scheduled to depart.
5. Match the declared station + boarding event time to validated scheduled departures. Display candidate services and the schedule difference. If multiple trips fit, ask the user to choose; if none fit, keep the observation unmatched rather than inventing a train identity.
6. Once a trip is selected/matched, calculate a schedule-relative segment using stop times. Label it `SCHEDULE_ESTIMATE`, not GPS/live. If schedule data is stale, absent, or inconsistent, show last-known/unknown instead of a precise position.
7. Near the scheduled destination arrival, send a dismissible in-app/PWA prompt: **“Sudah sampai tujuan? Sudah turun?”** User confirms arrival or says not yet. If not yet, allow a manual current-station update or keep journey active.
8. On confirmation, end the journey and optionally ask for a final crowd/seat report for the carriage. Reports remain voluntary.

## Community contribution
- Each current-station declaration, boarding confirmation, intermediate-station confirmation, and arrival confirmation is a time-stamped community observation.
- A user may separately submit train-level and carriage-level crowd/seat observations.
- A schedule match is derived evidence. It is not independent verification of boarding or physical train location.
- Aggregate observations only after deduplication by pseudonymous contributor and event window. Repeated prompts/updates from one account must not count as independent corroboration.
- Contradictory station reports, overlapping trip candidates, implausible travel times, stale timetable versions, and unusual event sequences must lower the displayed evidence state or be excluded pending review.
- Never expose a contributor's identity or public location. No raw GPS is collected in this mode.

## Prompt and notification rules
- Ask for the current station only when the user chooses this mode or starts a journey; do not repeatedly ask while idle.
- Boarding prompt appears after origin/destination selection and may be re-shown only when the user asks or at a reasonable, rate-limited point after a candidate departure.
- Arrival prompt is scheduled around the selected trip's scheduled arrival (initial target: five minutes before arrival; allow a follow-up window after arrival). It is a reminder, not proof the train has arrived.
- Every prompt is dismissible, snoozable, and non-blocking. No prompt while the user is interacting with an emergency/service alert screen.
- Use in-app prompt when push is unavailable or not permitted. Push notifications require explicit opt-in.
- Prompt cadence must be configurable and tested for annoyance/accessibility.

## Matching and uncertainty
- Match by station ID, user-event timestamp, service date, direction, selected origin/destination, and validated feed version.
- Use a bounded candidate window, initially ±20 minutes around the scheduled departure; tune using real observations. Do not widen it silently to force a match.
- Store time difference and match state: `UNMATCHED`, `UNIQUE_CANDIDATE`, `AMBIGUOUS`, `SCHEDULE_CONSISTENT`, or `SCHEDULE_INCONSISTENT`.
- If one candidate exists, show it as a suggested match and ask the user to confirm where practical. If multiple candidates exist, ask the user to choose. If no candidate exists, keep the station/time report without a trip association.
- A train's schedule-relative position is a model estimate. Delays, skipped stops, dwell changes, cancellations, and timetable errors can make it wrong.
- Do not use client clock alone as trusted truth. Store client event time and server receipt time separately; capture timezone and normalize to `Asia/Jakarta` for service matching. Detect large clock skew and ask the user to correct/confirm.
- Do not display a numeric confidence percentage until calibrated against ground truth. Prefer plain-language evidence labels and report counts.

## Disclosure copy
> Estimasi perjalanan berdasarkan stasiun dan waktu yang kamu masukkan, dicocokkan dengan jadwal. Ini bukan pelacakan GPS dan tidak memastikan kereta benar-benar berada di posisi tersebut. Jadwal dapat berubah dan laporan komunitas bisa keliru.

For community-derived position:
> Posisi perkiraan dari konfirmasi komunitas dan pencocokan jadwal. Bukan data resmi KAI dan belum tentu akurat untuk seluruh perjalanan.

## Data and privacy
- Save declared station ID, user event time, server receipt time, selected/matched trip, feed version, match difference/state, and pseudonymous contributor ID.
- Do not collect coordinates, device location, or background location in this mode.
- Do not publish an individual's journey trail. Public views show only sufficiently aggregated, time-bounded observations.
- Apply retention limits to raw journey events and support deletion according to the privacy policy.
- A user can stop/cancel the journey at any time. Do not infer that a user has alighted based solely on scheduled arrival.

## Acceptance criteria
- User can complete a journey with location permission denied or unavailable.
- No geolocation API call or permission prompt occurs in `MANUAL_NO_LOCATION` mode.
- Current station, destination, boarding, and arrival are separate explicit user inputs.
- Both observed event time and server receipt time are retained.
- Trip matching returns no match / ambiguous match honestly; it never forces a train identity.
- Position estimate is labelled `SCHEDULE_ESTIMATE` and visibly disclaimed.
- Arrival reminder is dismissible and never auto-ends the journey.
- Community aggregates deduplicate contributors and expose source, age, and disagreement.
- GPS-free reports can improve crowd/segment awareness for other users without exposing an individual's identity or route history.

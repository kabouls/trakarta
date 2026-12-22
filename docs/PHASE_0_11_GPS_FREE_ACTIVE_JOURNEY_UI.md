# Phase 11 — GPS-free Active Journey UI

Date: 22 December 2026

## Scope
Integrated the first user-facing manual journey flow into the standalone Trakarta prototype.

## User flow
1. Choose an origin and destination from the station catalogue.
2. Start a journey without requesting geolocation.
3. Explicitly confirm boarding after boarding.
4. Explicitly confirm arrival at the selected destination.
5. Cancel an active journey at any time.

## Privacy and evidence
- No browser geolocation API is called.
- Boarding and arrival are user declarations, not proof of physical presence.
- The session is held in page memory only and is not persisted after refresh/close.
- No network request, backend write, notification, or account is used.
- The UI clearly says this is a prototype and not a live KAI/KCI service.

## Verification
- Added tests for required controls, distinct origin/destination validation, explicit boarding/arrival confirmation, no GPS API, and no browser storage.
- Run `npm test`.
- Run `npm run validate:geo`.

## Remaining work
- Integrate the journey flow with a real validated service-stop timetable.
- Add journey history only after privacy/retention design and backend exist.
- Add optional GPS only after explicit, journey-scoped consent.
- Add reminders only when there is a trustworthy schedule source and notification permission.

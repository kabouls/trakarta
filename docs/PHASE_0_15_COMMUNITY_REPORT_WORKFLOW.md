# Phase 0.15 — Community report workflow

## Delivered
- Added a pure report workflow policy module in `src/report-workflow.js`.
- Survey prompt eligibility requires an explicitly onboard journey, has a maximum of three prompts per journey, and enforces a five-minute cooldown.
- Added report validation for train crowd, carriage crowd, platform crowd, queue, and disruption observations.
- Carriage reports require a manual onboard confirmation and a valid carriage index (1–12).
- Added a prototype report composer with separate train/carriage/platform scopes and a qualitative seat availability field.
- Local prototype submissions carry `USER_DECLARATION` evidence and a 20-minute expiry; reports exist only in page memory and are not transmitted or persisted.
- No-report state remains distinct from an empty/low-crowd observation.

## Deliberate limitations
- Reports are not shared with other users; there is no backend, authentication, abuse prevention, server timestamp, moderation, or identity verification.
- The local journey instance is a prototype identifier, not a KCI train number or verified physical trainset.
- The UI does not claim a report was uploaded. It explicitly states that it is local to the current page session.
- Prompt policy is implemented and unit-tested, but automated timed prompt presentation is not enabled in the prototype; the user opens the report composer manually.

## Verification
- `npm test`: 58 passed, 0 failed.
- `npm run validate:geo`: 13 GeoJSON files checked, 0 errors.
- Inline prototype JavaScript syntax checked with `node --check`.

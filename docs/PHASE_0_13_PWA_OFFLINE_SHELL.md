# Phase 0.13 — Installable PWA and Offline App Shell

## Delivered
- Web app manifest with standalone display metadata and a vector app icon.
- Service worker that caches the static application shell only.
- Install prompt appears only when the browser emits `beforeinstallprompt`; installation remains user-initiated.
- Online/offline status indicator and a persistent offline notice.
- Cache versioning removes older Trakarta shell caches during activation.
- External requests, non-GET requests, APIs, crowd reports, and map tiles are not cached by this worker.

## Offline guarantees and limits
The cached shell allows the prototype UI to reopen after it has been visited online in a supported browser. It does not make schedules, train positions, reports, maps, or any operational feed available offline. The current prototype continues to use illustrative/simulated train data. No backend sync queue, authentication, push notification, or data persistence was introduced.

Service worker registration requires HTTPS or localhost. Browser installability varies by browser and platform; SVG icon support also varies. This phase does not claim store distribution or verified installation on a physical device.

## Verification
- Automated manifest, registration UI, cache-scope, and asset tests.
- JavaScript syntax check for inline prototype script and service worker.
- Full project test suite and geospatial structural validation.

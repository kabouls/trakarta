# Product Decisions Register

Status: Approved by product owner · 2026-12-22

| # | Decision | Approved direction |
|---|---|---|
| 1 | Boarding detection | User-started Active Journey + explicit manual boarding confirmation |
| 2 | GPS | Optional, only during an active journey, with explicit permission |
| 3 | Community survey | Contextual survey prompts during an active journey plus manual reports |
| 4 | Accounts | Public browsing without login; account required to contribute |
| 5 | Occupancy | Train + carriage + observed seat availability |
| 6 | Notifications | Opt-in PWA push + in-app notifications |
| 7 | Offline | Cache last-known schedules, stations, routes, and recently viewed journeys |
| 8 | Scope | KRL Jabodetabek first; multi-mode-ready domain model |
| 9 | Languages | Indonesian and English from initial release |
| 10 | Budget | Rp0-first; no automatic paid upgrades or surprise billing |
| 11 | Identity | Anonymous publicly; internal pseudonymous reputation and abuse controls |
| 12 | Visual direction | Modern transit-intelligence dashboard, map-centric and clear |

## Consequences
- Active Journey is user-declared, not silently inferred. GPS is supporting context, not proof of boarding.
- Reports link to a trip only when sufficiently supported; otherwise they remain station/segment reports.
- Seat availability is an observation, never a guarantee.
- Push notifications require explicit permission and user controls.
- Offline data always displays its last-updated timestamp and is never labelled live.
- Indonesian and English strings must be externalized from the start.
- Free-tier hosting must have hard quota handling and no silent paid upgrade.
- KRL is the only initial operational scope; multi-mode is an architectural capability, not an MVP commitment.

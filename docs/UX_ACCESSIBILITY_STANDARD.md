# UX, Responsive Design & Accessibility Standard

## Product requirement
KRL Jakarta Live must provide a complete, equivalent experience on mobile phones, tablets, laptops, desktops, and large displays. Responsive behavior is a release requirement, not a later enhancement. No core feature may be desktop-only or require a mouse.

## Conformance target
- WCAG 2.2 Level AA for all user-facing flows.
- Semantic HTML first; ARIA only where native semantics are insufficient.
- Keyboard-only operation for navigation, maps, filters, timelines, forms, dialogs, and reports.
- Screen-reader names, roles, states, instructions, and meaningful status announcements.
- Text contrast >= 4.5:1 for normal text and >= 3:1 for large text and essential non-text UI components.
- Visible focus indicator and logical focus order; no keyboard traps.
- Minimum 44x44 CSS px target for primary touch controls as the product design standard (exceeds WCAG 2.2 AA's 24x24 minimum in most cases).
- Respect text resizing, browser zoom, reduced motion, and forced-colors/high-contrast settings.
- Never communicate status through color alone; pair color with text, icon, or pattern.

## Responsive behavior
- Mobile-first implementation with validated layouts at 320, 360, 390, 430, 600, 768, 834, 1024, 1280, 1440, and 1920 CSS px widths.
- No unintended horizontal scrolling at 320 CSS px or at 200% zoom for ordinary content.
- Navigation, filters, map controls, cards, tables, and forms must reflow rather than merely shrink.
- Touch interactions must not depend on hover. Provide equivalent tap and keyboard interactions.
- Dense data tables must have a deliberate small-screen presentation (responsive cards or an explicitly labelled scroll region).
- Map is an enhancement, not the only way to access transit information. Provide equivalent station, line, and train lists.
- Keep critical information and primary actions reachable with one hand on mobile where practical.
- Support portrait and landscape orientations.

## UX principles
- Follow Nielsen's usability heuristics and established human-centred design practices.
- Prioritize recognition over recall, clear system status, consistency, error prevention, recovery, and user control.
- Use progressive disclosure for operational complexity.
- Keep source, timestamp, freshness, and confidence visible for live, estimated, simulated, and community data.
- Use plain Indonesian language by default; avoid unexplained technical terms.
- Provide empty, loading, error, offline, stale-data, permission-denied, and success states.
- Avoid deceptive urgency, fabricated availability, or false precision in ETA and crowd predictions.
- Forms must explain required fields, validation errors, and successful submission. Preserve user input after recoverable errors.

## Map and data visualization accessibility
- Every map must have a non-map equivalent representation of stations, services, and selected train details.
- Provide keyboard-accessible map controls and a searchable station list.
- Train identity and service status must not rely on line color alone.
- Provide textual descriptions for selected features and announce meaningful selection changes without excessive live-region chatter.
- Motion must be pausable and respect `prefers-reduced-motion`.
- Time controls must be operable by keyboard and expose their current value and instructions.

## Quality gates before release
1. Automated axe-core scan: zero critical/serious violations on every primary route.
2. Manual WCAG 2.2 AA review, including focus visibility, reflow, contrast, labels, errors, status messages, and target size.
3. Keyboard-only test of every complete user journey.
4. Screen-reader smoke tests with NVDA + Firefox/Chrome and VoiceOver + Safari (plus TalkBack on Android where available).
5. Responsive visual and functional tests at the widths listed above, plus 200% and 400% zoom where applicable.
6. Reduced-motion and forced-colors tests.
7. Touch usability test on a real phone and tablet.
8. Performance checks on mid-range mobile hardware and constrained network conditions.
9. No release claim of WCAG conformance until automated and manual audits have been completed and documented.

## Current prototype status
The standalone prototype has received initial semantic, keyboard-focus, touch-target, responsive-breakpoint, reduced-motion, and live-announcement improvements. This is not a WCAG conformance certification. It still requires browser-based responsive testing, automated axe-core testing, and manual assistive-technology testing before any claim that all criteria pass.


## Map and moving-train interaction

- Train markers must be positioned from the same route geometry drawn on screen; never animate between arbitrary coordinates.
- Heading must follow the local route tangent.
- Route identity must be communicated by color **and** text/legend; color cannot be the only cue.
- Playback must use `requestAnimationFrame` with elapsed-time integration, not `setInterval` for visual animation.
- Cache static geometry measurements and avoid layout reads/writes unrelated to the animation.
- Pause animation when the page is hidden; respect `prefers-reduced-motion`.
- Keep timeline scrubbing responsive and avoid announcing every animation frame to screen readers. Announce only user-initiated time changes.
- Train markers must remain visually distinguishable at mobile sizes and must not obscure station labels or controls.
- Do not describe schematic or timetable-derived motion as GPS/live tracking.


## Map interaction and low-power device requirements

- Train markers are keyboard-operable controls (`role=button`, `tabindex=0`) and support pointer, Enter, and Space activation.
- Selecting a train exposes a persistent detail panel with route, demo trip identifier, origin/destination, approximate simulated position, crowd indicator, and progress.
- Selecting a route filters both map markers and the corresponding active fleet list at the selected simulation time.
- Fleet list items provide an accessible alternative to selecting small SVG map markers.
- SVG path coordinates are sampled once during initialization and interpolated during playback to reduce per-frame geometry calculations.
- Low-power / data-saving devices target 30fps; other devices target 60fps. UI detail/list updates are throttled separately from marker rendering.
- No claim of universal zero-lag performance is permitted without testing representative devices and browsers.
- Current fleet identities, positions, and crowd levels are illustrative only until a verified timetable and community data service are connected.


## Approved product-specific UX requirements
### Active Journey
- Starting a journey is an explicit action with origin, destination, and trip context.
- GPS is optional and requested only after journey start with a plain-language explanation.
- Active state is persistent and visible, with End Journey and Cancel controls.
- Boarding confirmation is a separate explicit action; GPS never proves boarding.
- Survey prompts are dismissible, rate-limited, and active-journey-only.
- Do not prompt while boarding, crossing tracks, or using stairs; defer to a safe stationary moment.
- GPS denied/unavailable/poor accuracy never blocks reporting.
### Guest and account UX
- Public information is browseable without registration. Explain login only when a user attempts to contribute or personalize.
- Public reports display anonymous contributor labels.
### Occupancy and seat reports
- Separate train crowd, carriage crowd, and observed seat availability. Show count, age, and evidence level. Never guarantee a seat.
### Bilingual UX
- Indonesian and English are available from initial release. Use locale-aware date/time formatting and a persistent language preference.
### Offline and notifications
- Offline pages show clear offline/stale indicators and last-updated time. Push is opt-in and configurable.

# Phase 0.17 — Indonesian and English foundation

## Delivered
- Added a dependency-free locale dictionary module with Indonesian (`id`) and English (`en`).
- Added an accessible language selector to the prototype header.
- Added live language switching for the primary map, fleet, journey, report, and data-integrity headings/actions.
- Updates the document language attribute when switching.
- Indonesian remains the default locale.

## Limitations
- This is a first bilingual surface, not a complete translation of every prototype sentence, station name, data label, validation message, or generated train detail.
- Language selection is session-only and resets to Indonesian after reload; no preference is stored.
- RTL support is not needed for the currently supported languages.

## Verification
- Unit tests cover locale support, fallback behavior, and prototype selector wiring.
- Browser-level visual review remains outstanding.

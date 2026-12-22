# Phase 0.21 — Project binding and migration gate

## Project binding
- Provider: Supabase Free
- Project reference: `cudczqsjgxtsoyuxapni`
- Project URL: `https://cudczqsjgxtsoyuxapni.supabase.co`
- Dashboard-reported status at owner handoff: Healthy
- Dashboard-reported migration count: none
- Dashboard-reported backups: none

Only the non-secret project reference and URL are recorded. No database password, publishable key, secret key, or service-role key is stored in this repository.

## Local changes
- Supabase CLI project binding now uses the supplied project reference.
- `.env.example` contains the project URL and a placeholder for the publishable key.
- `.env.local` remains ignored by Git.

## Migration gate remains CLOSED
The historical SQL is not a deployable migration chain. In particular:
- `db/schema.sql` defines the original feed/station/trip/report foundation.
- `001_active_journey_and_report_context.sql` defines one journey-session model.
- `0016_journey_and_report_integrity.sql` defines a second, incompatible journey-session model and depends on base tables.
- Fleet and official-schedule migrations depend on `train_instances`, `users`, `community_reports`, and `data_sources` from different historical schema versions.
- `003_manual_no_location_journey.sql` depends on the first journey-session model.

No `supabase db push`, hosted SQL execution, or remote schema modification has been performed.

## Required before opening the gate
1. Choose one canonical journey model and migrate all dependent features to it.
2. Generate a single ordered baseline migration from the reconciled schema.
3. Define least-privilege RLS policies for each table; public read, authenticated write, owner-only journey reads, and moderator actions must be explicit.
4. Replay migrations on a clean local Supabase/Postgres + PostGIS instance.
5. Test anonymous and authenticated access paths, including negative tests proving unauthorized reads/writes fail.
6. Obtain explicit owner approval before applying any migration to the hosted project.

## Current result
Project binding is prepared. Database integration is not connected. The migration gate remains closed by design.

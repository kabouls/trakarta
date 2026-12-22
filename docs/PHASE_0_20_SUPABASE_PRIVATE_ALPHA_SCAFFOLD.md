# Phase 0.20 — Supabase private-alpha scaffold

## Decision
Supabase Free is the selected backend for private alpha. Cloudflare Pages remains the proposed static frontend host. The owner created the hosted project and supplied its non-secret Project Reference. The project dashboard reported Healthy, with no migrations applied. This is still a local configuration update only; no remote database has been accessed or modified.

## Added
- `supabase/config.toml` bound to project ref `cudczqsjgxtsoyuxapni`, with local development defaults and Postgres 17 target.
- `.env.example` containing the known project URL and a browser-safe publishable-key placeholder.
- `.gitignore` rules for local environment files and build output.
- `supabase/migrations/README.md` documenting the migration safety gate.

## Security posture
- Never expose `service_role` or database passwords in browser code, Git, logs, or chat.
- Browser access must use a publishable key and strict RLS.
- Public read and authenticated write access must be separately designed.
- User identity must map to `auth.uid()`; do not trust a client-supplied `user_id`.
- No user data or operational feed has been seeded into a hosted project.

## Migration blocker
The historical SQL files contain overlapping, incompatible journey schemas and dependencies that are not yet represented by a single ordered migration chain. They are intentionally not copied into `supabase/migrations` and must not be pushed as-is.

## User action required later
Before any remote migration: reconcile the historical SQL into one canonical baseline, replay it against a clean local Supabase stack, review RLS, and obtain explicit owner approval. The publishable key can be entered locally. Do not share the database password or service-role key.

## Verification
Static config and secret-hygiene checks only. No Supabase CLI login, local Docker stack, remote database, or live auth flow was available in this environment.

# Migration gate — do not deploy yet

The provider has been selected, but the existing provider-neutral SQL history is not safe to push as-is.

Reasons:
- `db/schema.sql` and `db/migrations/001_active_journey_and_report_context.sql` describe overlapping but incompatible journey models.
- `db/migrations/0016_journey_and_report_integrity.sql` assumes the newer journey model and base tables already exist.
- Fleet and GAPEKA migrations depend on tables introduced by the fleet provenance migration.
- Existing files are historical design artifacts, not a verified ordered Supabase migration chain.
- RLS policies, `auth.users` profile mapping, public read policy, authenticated write policy, and moderator roles are not yet finalized.

Do not run `supabase db push` until a canonical baseline migration has been generated, replayed against a clean local Supabase stack, and reviewed. Never apply the old `db/` SQL files directly to the hosted project.

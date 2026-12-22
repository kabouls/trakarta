# Phase 0.19 — Deployment provider evaluation

**Review date:** 2026-12-22
**Decision status:** Recommendation ready; owner approval/account access required before provisioning.

## Requirements used
- Keep the existing PostgreSQL/PostGIS data model and migration path.
- Public read access without account; authenticated contributions.
- Relational journey, report, moderation, source-provenance, and timetable data.
- Spatial types/indexes for stations and track geometry.
- Rp0-first with no automatic paid upgrade.
- Quota exhaustion must fail safely and must not silently convert to paid usage.

## Current public plan comparison

| Capability | Supabase Free | Cloudflare Workers Free + D1 |
|---|---|---|
| Database model | Managed PostgreSQL | SQLite-compatible D1 |
| Included database | 500 MB/project | 5 GB total D1 storage |
| Usage allowance | 50,000 MAU; 5 GB egress; 1 GB file storage | 5 million rows read/day; 100,000 rows written/day |
| API/compute | Unlimited API requests on Free; shared database compute | 100,000 Worker requests/day; 10 ms CPU per request |
| Spatial stack | PostGIS supported as a PostgreSQL extension | No PostGIS; D1 docs list FTS5, JSON and math extensions |
| Inactivity behavior | Free projects pause after 1 week of low activity | Workers/D1 scale-to-zero; no per-hour D1 compute charge |
| Key limitation | No automatic backups on Free; project pause; small 500 MB database | Requires changing spatial data model and moving spatial queries into another service/runtime |

Sources:
- Supabase pricing and free quotas: https://supabase.com/pricing
- Supabase Free project pause and database details: https://supabase.com/kb/faqs/platform/database-only-cost
- Supabase PostGIS support and schema guidance: https://supabase.com/docs/guides/database/extensions/postgis
- Cloudflare D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- D1 supported SQLite extensions: https://developers.cloudflare.com/d1/sql-api/sql-statements/

## Recommendation
Use **Supabase Free for the first controlled MVP**, with static PWA hosting on Cloudflare Pages if desired. The decisive reason is preserving the existing PostgreSQL/PostGIS architecture and gaining managed Auth/RLS pathways without redesigning the geospatial data model. This is a technical recommendation, not a claim that the Free plan is production-reliable.

Do not use Supabase Free for a public launch where uninterrupted availability, managed backups, or passenger reliance is expected: free projects can pause after inactivity and Free does not include automatic backups. Before launch, confirm an export/backup routine and decide whether a paid reliability tier is acceptable.

Cloudflare D1 remains a valid alternative only if the project accepts a SQLite-specific schema and moves geometry indexing/routing out of D1. It is not a drop-in replacement for the current PostGIS schema.

## Cost safety controls
- Start with Free only; do not add a payment method or upgrade plan during setup unless the owner explicitly approves.
- Keep database writes behind authenticated API/RLS policies; never expose service-role keys in the browser.
- Add rate limits and per-user submission caps before enabling reports.
- Configure usage alerts and test quota exhaustion.
- On quota exhaustion, disable contribution writes and preserve public read-only behavior where available; never queue unbounded retries.
- Keep map tiles and third-party data rights outside the database-cost assumption.

## Owner approval required
1. Create or authorize access to a Supabase project in the owner's account.
2. Confirm whether Supabase Free's pause/no-backup limitations are acceptable for a private alpha.
3. Confirm whether Cloudflare Pages may host the static PWA.
4. Provide no passwords or service-role secrets in chat; secrets must be entered directly into the provider's secret manager.

No account has been created, no provider has been connected, no database has been provisioned, and no deployment has occurred in this phase.

# Zero-Cost-First Hosting & Operations Policy

## Objective
Target IDR 0 cash operating cost for the initial public MVP while acknowledging that free tiers have quotas, pauses, changing terms, and no guaranteed uptime.

## Billing safeguards
- Do not enable automatic paid upgrades or usage-based billing without explicit product-owner approval.
- Use free plans only where current provider terms permit the intended use.
- Configure hard quotas, spending limits, and alerts where available.
- When quotas are reached, degrade gracefully: serve cached static data, reduce refresh frequency, or pause nonessential writes with clear feedback.
- Never silently switch to a paid provider.
- Never promise unlimited capacity, SLA, or zero downtime on free tiers.

## Candidate stack (verify terms and limits before launch)
- Static frontend: Cloudflare Pages or another suitable free static host.
- Lightweight API: Cloudflare Workers free allowance, with strict quota handling.
- Database: compare Cloudflare D1 and Supabase Free; choose one primary database for MVP.
- Map: MapLibre GL JS.
- Map data: OpenStreetMap with attribution. Do not use OSM community tile servers as an unlimited production CDN.
- PWA push: Web Push where supported; opt-in only.
- Domain: provider subdomain initially; custom domain optional and may cost money.

## Architecture implications
- Prefer static assets and cacheable read APIs.
- Avoid always-on servers, Redis, Kubernetes, and microservices until measured needs justify them.
- Batch timetable imports and precompute derived data.
- Avoid continuous polling of third-party websites.
- Version map and timetable data.
- Rate-limit user-generated writes.
- Store minimal user data; avoid raw GPS retention.

## Graceful degradation
1. Continue serving cached station, line, and timetable data.
2. Reduce noncritical refresh rates.
3. Pause or queue nonessential writes if database quota is exhausted.
4. Show last-updated timestamps for cached data.
5. Disable expensive optional analytics first.
6. Never label stale data as live.
7. Never incur charges automatically to preserve availability.

## Acceptance
- No automatic paid overage.
- Quota and outage states tested.
- Cached information remains useful where possible.
- Provider terms and quotas rechecked immediately before deployment.

#!/usr/bin/env node
/**
 * Quick CLI helper to publish an official @CommuterLine / KAI disruption alert
 * straight to https://trakarta.pages.dev/api/alerts.
 *
 * Usage:
 *   $env:TRAKARTA_ADMIN_TOKEN="your-token"
 *   node scripts/post-alert.mjs "Gangguan wesel di Stasiun Manggarai, antrean lintas Bogor" "https://x.com/CommuterLine/status/..."
 */
const [title, sourceUrl, sourceName = '@CommuterLine'] = process.argv.slice(2);
const token = process.env.TRAKARTA_ADMIN_TOKEN;
const apiBase = process.env.TRAKARTA_API_BASE || 'https://trakarta.pages.dev';

if (!token) {
  console.error('Error: set TRAKARTA_ADMIN_TOKEN environment variable first.');
  process.exit(1);
}
if (!title || !sourceUrl) {
  console.error('Usage: node scripts/post-alert.mjs "<alert text>" "<official post URL>" [sourceName]');
  process.exit(1);
}

const res = await fetch(`${apiBase}/api/alerts`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({
    title,
    summary: title,
    sourceUrl,
    sourceName,
    sourceKind: 'OFFICIAL_SOCIAL',
  }),
});

const data = await res.json();
if (!res.ok) {
  console.error('Failed:', res.status, data);
  process.exit(1);
}
console.log('Published official alert:', data);

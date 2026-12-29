import {
  isKrlRelevant,
  parseGoogleNewsRss,
  parseIndonesianKrlAlert,
  type AlertSeverity,
  type RouteId,
} from '../../worker/src/parser';

interface D1Result<T = unknown> {
  results?: T[];
  meta?: { changes?: number };
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = unknown>(): Promise<D1Result<T>>;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<D1Result>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
}

interface Env {
  DB: D1DatabaseLike;
  ADMIN_TOKEN?: string;
  HASH_SALT?: string;
  TURNSTILE_SECRET_KEY?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
}

const ALLOWED_ORIGINS = new Set([
  'https://trakarta.pages.dev',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

const CROWD_WINDOW_MS = 20 * 60 * 1000;
const CROWD_MIN_SUFFICIENT = 3;
const RATE_LIMIT_TARGET_MS = 15 * 60 * 1000;
const RATE_LIMIT_GLOBAL_MS = 60 * 60 * 1000;
const RATE_LIMIT_GLOBAL_MAX = 5;
const RSS_POLL_INTERVAL_MS = 10 * 60 * 1000;

const RSS_FEED_URL =
  'https://news.google.com/rss/search?q=(%22Commuter+Line%22+OR+%22KRL+Jabodetabek%22)+(gangguan+OR+rekayasa+OR+keterlambatan+OR+anjlok+OR+normal+kembali)&hl=id&gl=ID&ceid=ID:id';

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') ?? '';
  const allowOrigin =
    ALLOWED_ORIGINS.has(origin) || origin.endsWith('.trakarta.pages.dev')
      ? origin
      : 'https://trakarta.pages.dev';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  request: Request,
  body: unknown,
  status = 200,
  cacheControl = 'no-store'
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      ...corsHeaders(request),
    },
  });
}

async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function timingSafeTokenEqual(provided: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const a = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(provided)));
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(expected)));
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function computeReporterHash(request: Request, env: Env): Promise<string> {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const ua = (request.headers.get('User-Agent') ?? '').slice(0, 120);
  const dayKey = new Date().toISOString().slice(0, 10);
  const salt = env.HASH_SALT ?? 'trakarta-daily-v1';
  return sha256Hex(`${dayKey}|${salt}|${ip}|${ua}`);
}

function trimmedMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length >= 5) {
    sorted.shift();
    sorted.pop();
  }
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

async function pollRssAlerts(env: Env, nowMs: number): Promise<{ inserted: number; checked: number }> {
  await env.DB.prepare(
    `INSERT INTO sync_meta (key, value) VALUES ('last_rss_poll_at', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  )
    .bind(String(nowMs))
    .run();

  const maxAgeMs = 72 * 60 * 60 * 1000;
  const res = await fetch(RSS_FEED_URL, {
    headers: { 'User-Agent': 'TrakartaBot/1.0 (+https://trakarta.pages.dev)' },
  });
  if (!res.ok) return { inserted: 0, checked: 0 };

  const xml = await res.text();
  const entries = parseGoogleNewsRss(xml, 15);
  let inserted = 0;

  for (const entry of entries) {
    if (nowMs - entry.publishedAt > maxAgeMs) continue;
    const combinedText = `${entry.title} ${entry.summary}`;
    if (!isKrlRelevant(combinedText)) continue;

    const parsed = parseIndonesianKrlAlert(combinedText);
    const id = `rss_${(await sha256Hex(entry.title.toLowerCase())).slice(0, 16)}`;
    const expiresAt = entry.publishedAt + parsed.ttlMs;

    const result = await env.DB.prepare(
      `INSERT OR IGNORE INTO alerts
        (id, source_kind, source_name, source_url, title, summary, severity, status, affected_routes, affected_stations, published_at, expires_at, created_at)
       VALUES (?, 'MEDIA_RSS', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        entry.sourceName,
        entry.link,
        entry.title,
        entry.summary,
        parsed.severity,
        parsed.status,
        JSON.stringify(parsed.routes),
        JSON.stringify(parsed.stations),
        entry.publishedAt,
        expiresAt,
        nowMs
      )
      .run();

    if ((result.meta?.changes ?? 0) > 0) inserted++;
  }

  await env.DB.prepare(`DELETE FROM crowd_reports WHERE created_at < ?`)
    .bind(nowMs - 24 * 60 * 60 * 1000)
    .run();

  return { inserted, checked: entries.length };
}

async function getCrowdSummary(env: Env, nowMs: number) {
  const cutoff = nowMs - CROWD_WINDOW_MS;
  const rows = await env.DB.prepare(
    `SELECT target_type, target_id, level, reporter_hash, created_at
     FROM crowd_reports
     WHERE retracted = 0 AND created_at >= ?
     ORDER BY created_at DESC`
  )
    .bind(cutoff)
    .all<{
      target_type: string;
      target_id: string;
      level: number;
      reporter_hash: string;
      created_at: number;
    }>();

  const grouped = new Map<
    string,
    {
      targetType: string;
      targetId: string;
      byReporter: Map<string, { level: number; createdAt: number }>;
    }
  >();

  for (const r of rows.results ?? []) {
    const key = `${r.target_type}:${r.target_id}`;
    let bucket = grouped.get(key);
    if (!bucket) {
      bucket = { targetType: r.target_type, targetId: r.target_id, byReporter: new Map() };
      grouped.set(key, bucket);
    }
    if (!bucket.byReporter.has(r.reporter_hash)) {
      bucket.byReporter.set(r.reporter_hash, { level: r.level, createdAt: r.created_at });
    }
  }

  const items: Record<
    string,
    {
      targetType: string;
      targetId: string;
      count: number;
      confidence: 'SUFFICIENT' | 'SPARSE';
      level: number | null;
      updatedAt: number;
    }
  > = {};

  for (const [key, bucket] of grouped.entries()) {
    const vals = [...bucket.byReporter.values()];
    const count = vals.length;
    const updatedAt = vals.reduce((m, v) => Math.max(m, v.createdAt), 0);
    const sufficient = count >= CROWD_MIN_SUFFICIENT;
    items[key] = {
      targetType: bucket.targetType,
      targetId: bucket.targetId,
      count,
      confidence: sufficient ? 'SUFFICIENT' : 'SPARSE',
      level: sufficient ? trimmedMedian(vals.map((v) => v.level)) : null,
      updatedAt,
    };
  }

  return {
    items,
    windowMinutes: 20,
    minReportsForColor: CROWD_MIN_SUFFICIENT,
    fetchedAt: nowMs,
  };
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(request) });
  }

  const url = new URL(request.url);
  const path = url.pathname;
  const nowMs = Date.now();

  try {
    if (path === '/api/health' && request.method === 'GET') {
      return jsonResponse(request, { ok: true, service: 'trakarta-pages-api', now: nowMs });
    }

    if (path === '/api/alerts' && request.method === 'GET') {
      // Lazy 10-min RSS poll: sync on first ever boot, background refresh thereafter
      const metaRow = await env.DB.prepare(
        `SELECT value FROM sync_meta WHERE key = 'last_rss_poll_at'`
      ).first<{ value: string }>();
      const lastPoll = metaRow ? Number(metaRow.value) : 0;
      if (!lastPoll) {
        try {
          await pollRssAlerts(env, nowMs);
        } catch {
          // Non-fatal: still return DB rows
        }
      } else if (nowMs - lastPoll > RSS_POLL_INTERVAL_MS) {
        context.waitUntil(pollRssAlerts(env, nowMs).catch(() => {}));
      }

      const recentCutoff = nowMs - 72 * 60 * 60 * 1000;
      const rows = await env.DB.prepare(
        `SELECT id, source_kind, source_name, source_url, title, summary, severity, status,
                affected_routes, affected_stations, published_at, expires_at
         FROM alerts
         WHERE published_at >= ?
         ORDER BY published_at DESC
         LIMIT 25`
      )
        .bind(recentCutoff)
        .all<{
          id: string;
          source_kind: string;
          source_name: string;
          source_url: string;
          title: string;
          summary: string;
          severity: AlertSeverity;
          status: string;
          affected_routes: string;
          affected_stations: string;
          published_at: number;
          expires_at: number;
        }>();

      const alerts = (rows.results ?? []).map((r) => {
        const isExpired = nowMs > r.expires_at;
        return {
          id: r.id,
          sourceKind: r.source_kind,
          sourceName: r.source_name,
          sourceUrl: r.source_url,
          title: r.title,
          summary: r.summary,
          severity: r.severity,
          status: r.status === 'RESOLVED' ? 'RESOLVED' : isExpired ? 'STALE' : 'ACTIVE',
          affectedRoutes: JSON.parse(r.affected_routes || '[]') as RouteId[],
          affectedStations: JSON.parse(r.affected_stations || '[]') as string[],
          publishedAt: r.published_at,
          expiresAt: r.expires_at,
        };
      });

      return jsonResponse(request, { alerts, fetchedAt: nowMs }, 200, 'public, max-age=60');
    }

    if (path === '/api/alerts' && request.method === 'POST') {
      if (!env.ADMIN_TOKEN) {
        return jsonResponse(request, { error: 'Admin relay not configured' }, 503);
      }
      const auth = request.headers.get('Authorization') ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (!token || !(await timingSafeTokenEqual(token, env.ADMIN_TOKEN))) {
        return jsonResponse(request, { error: 'Unauthorized' }, 401);
      }

      const body = (await request.json()) as {
        title?: string;
        summary?: string;
        sourceName?: string;
        sourceUrl?: string;
        sourceKind?: string;
        severity?: AlertSeverity;
        status?: 'ACTIVE' | 'RESOLVED';
        routes?: RouteId[];
        stations?: string[];
        ttlMinutes?: number;
      };

      const title = (body.title ?? '').trim();
      const sourceUrl = (body.sourceUrl ?? '').trim();
      if (!title || !sourceUrl) {
        return jsonResponse(request, { error: 'title and sourceUrl are required' }, 400);
      }

      const summary = (body.summary ?? title).trim();
      const parsed = parseIndonesianKrlAlert(`${title} ${summary}`);
      const id = `adm_${crypto.randomUUID().slice(0, 12)}`;
      const ttlMs = body.ttlMinutes
        ? Math.max(15, Math.min(1440, body.ttlMinutes)) * 60 * 1000
        : parsed.ttlMs;

      await env.DB.prepare(
        `INSERT INTO alerts
          (id, source_kind, source_name, source_url, title, summary, severity, status, affected_routes, affected_stations, published_at, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          id,
          body.sourceKind ?? 'OFFICIAL_SOCIAL',
          body.sourceName ?? '@CommuterLine',
          sourceUrl,
          title,
          summary,
          body.severity ?? parsed.severity,
          body.status ?? parsed.status,
          JSON.stringify(body.routes ?? parsed.routes),
          JSON.stringify(body.stations ?? parsed.stations),
          nowMs,
          nowMs + ttlMs,
          nowMs
        )
        .run();

      return jsonResponse(request, { ok: true, id }, 201);
    }

    if (path === '/api/crowd' && request.method === 'GET') {
      const summary = await getCrowdSummary(env, nowMs);
      return jsonResponse(request, summary, 200, 'public, max-age=20');
    }

    if (path === '/api/crowd' && request.method === 'POST') {
      const body = (await request.json()) as {
        targetType?: string;
        targetId?: string;
        level?: number;
        turnstileToken?: string;
      };

      // Optional Cloudflare Turnstile server-side verification (auto-activates when TURNSTILE_SECRET_KEY is set)
      if (env.TURNSTILE_SECRET_KEY) {
        const token = (body.turnstileToken ?? '').trim();
        if (!token) {
          return jsonResponse(request, { error: 'Verifikasi anti-bot diperlukan.' }, 403);
        }
        const form = new URLSearchParams();
        form.set('secret', env.TURNSTILE_SECRET_KEY);
        form.set('response', token);
        const ip = request.headers.get('CF-Connecting-IP');
        if (ip) form.set('remoteip', ip);
        const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          body: form,
        });
        const verifyData = (await verifyRes.json()) as { success?: boolean };
        if (!verifyData.success) {
          return jsonResponse(request, { error: 'Verifikasi anti-bot gagal. Coba lagi.' }, 403);
        }
      }

      const targetType = body.targetType ?? '';
      const targetId = (body.targetId ?? '').trim().slice(0, 64);
      const level = Number(body.level);

      if (
        !['station', 'train', 'lane'].includes(targetType) ||
        !targetId ||
        !Number.isInteger(level) ||
        level < 1 ||
        level > 5
      ) {
        return jsonResponse(request, { error: 'Invalid crowd report payload' }, 400);
      }

      const reporterHash = await computeReporterHash(request, env);

      const globalCountRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM crowd_reports WHERE reporter_hash = ? AND retracted = 0 AND created_at >= ?`
      )
        .bind(reporterHash, nowMs - RATE_LIMIT_GLOBAL_MS)
        .first<{ cnt: number }>();

      const existingTarget = await env.DB.prepare(
        `SELECT id FROM crowd_reports WHERE reporter_hash = ? AND target_type = ? AND target_id = ? AND retracted = 0 AND created_at >= ? LIMIT 1`
      )
        .bind(reporterHash, targetType, targetId, nowMs - RATE_LIMIT_TARGET_MS)
        .first<{ id: string }>();

      if (!existingTarget && (globalCountRow?.cnt ?? 0) >= RATE_LIMIT_GLOBAL_MAX) {
        return jsonResponse(
          request,
          { error: 'Terlalu banyak laporan dalam 1 jam terakhir. Coba lagi nanti.' },
          429
        );
      }

      const reportId = existingTarget?.id ?? `cr_${crypto.randomUUID().slice(0, 12)}`;
      if (existingTarget) {
        await env.DB.prepare(`UPDATE crowd_reports SET level = ?, created_at = ? WHERE id = ?`)
          .bind(level, nowMs, reportId)
          .run();
      } else {
        await env.DB.prepare(
          `INSERT INTO crowd_reports (id, target_type, target_id, level, reporter_hash, created_at, retracted)
           VALUES (?, ?, ?, ?, ?, ?, 0)`
        )
          .bind(reportId, targetType, targetId, level, reporterHash, nowMs)
          .run();
      }

      const summary = await getCrowdSummary(env, nowMs);
      return jsonResponse(request, { ok: true, reportId, summary }, 201);
    }

    if (path === '/api/crowd/retract' && request.method === 'POST') {
      const body = (await request.json()) as { reportId?: string };
      const reportId = (body.reportId ?? '').trim();
      if (!reportId) {
        return jsonResponse(request, { error: 'reportId is required' }, 400);
      }
      const reporterHash = await computeReporterHash(request, env);
      await env.DB.prepare(
        `UPDATE crowd_reports SET retracted = 1 WHERE id = ? AND reporter_hash = ?`
      )
        .bind(reportId, reporterHash)
        .run();

      const summary = await getCrowdSummary(env, nowMs);
      return jsonResponse(request, { ok: true, summary });
    }

    return jsonResponse(request, { error: 'Not found' }, 404);
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', path, message: String(err) }));
    return jsonResponse(request, { error: 'Internal server error' }, 500);
  }
}

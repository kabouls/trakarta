interface Env {
  DB?: D1Database;
}

interface JourneyFeedbackPayload {
  rating?: number;
  note?: string;
  originId?: string;
  destId?: string;
  variant?: string;
  modes?: string;
  source?: string;
  platform?: string;
}

async function sha256Short(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const onRequestPost: PagesFunction<Env> = async (context) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };

  let body: JourneyFeedbackPayload;
  try {
    body = (await context.request.json()) as JourneyFeedbackPayload;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'invalid_json' }), { status: 400, headers });
  }

  const rating = Math.round(Number(body.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return new Response(JSON.stringify({ ok: false, error: 'invalid_rating' }), { status: 400, headers });
  }

  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 280) : '';
  const originId = String(body.originId || '').slice(0, 24);
  const destId = String(body.destId || '').slice(0, 24);
  const variant = ['fastest', 'cheapest', 'comfiest'].includes(String(body.variant))
    ? String(body.variant)
    : 'fastest';
  const modes = String(body.modes || '').slice(0, 48);
  const source = body.source === 'preset' ? 'preset' : 'instant';
  const platform = body.platform === 'android' ? 'android' : 'web';

  if (!context.env.DB) {
    return new Response(JSON.stringify({ ok: true, stored: false }), { status: 200, headers });
  }

  const ip = context.request.headers.get('CF-Connecting-IP') || 'anon';
  const ua = context.request.headers.get('User-Agent') || '';
  const clientHash = await sha256Short(`${ip}|${ua.slice(0, 48)}`);
  const nowSec = Math.floor(Date.now() / 1000);

  try {
    await context.env.DB.prepare(
      `INSERT INTO journey_feedback
        (rating, note, origin_id, dest_id, variant, modes, source, platform, client_hash, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`,
    )
      .bind(rating, note || null, originId, destId, variant, modes, source, platform, clientHash, nowSec)
      .run();

    return new Response(JSON.stringify({ ok: true, stored: true }), { status: 200, headers });
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'db_error' }), { status: 500, headers });
  }
};

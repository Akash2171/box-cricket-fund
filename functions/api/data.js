// Cloudflare Pages Function: /api/data
// Live copy of events.json kept in KV so changes show on the site in seconds,
// without waiting for a rebuild. GitHub stays the history/backup.

import { json, isAdmin } from "../../lib/auth.js";

const KEY = "data";
const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };

export async function onRequestGet({ request, env }) {
  if (env.DONATIONS) {
    const v = await env.DONATIONS.get(KEY);
    if (v) return new Response(v, { headers });
  }
  // Not set up yet / nothing saved: serve the file from the last build.
  const r = await env.ASSETS.fetch(new URL("/data/events.json", request.url));
  return new Response(await r.text(), { status: r.status, headers });
}

export async function onRequestPut({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
  const txt = await request.text();
  if (txt.length > 500000) return json({ error: "too large" }, 413);
  try {
    const d = JSON.parse(txt);
    if (!d || !Array.isArray(d.events)) throw new Error();
  } catch {
    return json({ error: "invalid data" }, 400);
  }
  await env.DONATIONS.put(KEY, txt);
  return json({ ok: true });
}

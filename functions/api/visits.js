// Cloudflare Pages Function: /api/visits
// Simple visitor counter. Each browser reports once per day; no names, IPs or devices are stored.
// One KV key per visit (v:<date>:<n|r>:<random>), so simultaneous visitors never overwrite each other.
// n = first visit ever from that browser, r = returning.

import { json, isAdmin } from "../../lib/auth.js";

const istDay = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

export async function onRequestPost({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  if (/bot|crawl|spider|preview|headless/i.test(request.headers.get("user-agent") || "")) return json({ ok: true });
  let b = {};
  try { b = (await request.json()) || {}; } catch {}
  await env.DONATIONS.put(`v:${istDay()}:${b.first ? "n" : "r"}:${crypto.randomUUID().slice(0, 12)}`, "");
  return json({ ok: true });
}

// Public pages read a saved total, recounted at most every few minutes to stay
// inside the free plan's daily list() limit. The organiser always gets an exact count.
const TOTAL = "visits";
const MAX_AGE = 5 * 60 * 1000;

export async function onRequestGet({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  if (request.headers.get("authorization")) {
    if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
    return json(await count(env));
  }
  let saved = null;
  try { saved = JSON.parse(await env.DONATIONS.get(TOTAL)); } catch {}
  if (saved && Date.now() - saved.at < MAX_AGE) return json({ visitors: saved.visitors });
  try {
    const { visitors } = await count(env);
    await env.DONATIONS.put(TOTAL, JSON.stringify({ visitors, at: Date.now() }));
    return json({ visitors });
  } catch {
    return saved ? json({ visitors: saved.visitors }) : json({ error: "unavailable" }, 503);
  }
}

async function count(env) {
  const today = istDay();
  const out = { visitors: 0, visits: 0, today: 0, since: null };
  let cursor;
  do {
    const l = await env.DONATIONS.list({ prefix: "v:", cursor });
    for (const k of l.keys) {
      const [, day, kind] = k.name.split(":");
      out.since = out.since || day; // keys are listed in date order
      out.visits++;
      if (kind === "n") out.visitors++;
      if (day === today) out.today++;
    }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return out;
}

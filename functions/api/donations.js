// Cloudflare Pages Function: /api/donations
// Contributors submit their own name + amount; entries wait in KV until the organiser approves them.
// Needs a KV namespace bound to this Pages project as DONATIONS.

import { json, isAdmin } from "../../lib/auth.js";

async function listAll(env, prefix) {
  const items = [];
  let cursor;
  do {
    const l = await env.DONATIONS.list({ prefix, cursor });
    for (const k of l.keys) if (k.metadata) items.push({ id: k.name, ...k.metadata });
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return items;
}

// The free plan allows few list() calls per day but many reads, so pages poll one saved
// copy of the waiting list. The p: keys stay the source of truth; the copy is rebuilt
// from them on every change and whenever the organiser page asks for a sync.
const INDEX = "pending";
const byTime = (a, b) => String(a.at).localeCompare(String(b.at));

async function rebuild(env, { add, drop } = {}) {
  let items = await listAll(env, "p:");
  // list() can lag a moment behind a write, so apply this change explicitly.
  if (add && !items.some((x) => x.id === add.id)) items.push(add);
  if (drop) items = items.filter((x) => x.id !== drop);
  items.sort(byTime);
  const txt = JSON.stringify(items);
  if (txt !== (await env.DONATIONS.get(INDEX))) await env.DONATIONS.put(INDEX, txt);
  return items;
}

export async function onRequestGet({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  const wantsAdmin = !!request.headers.get("authorization");
  if (wantsAdmin && !(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);

  const sync = wantsAdmin && new URL(request.url).searchParams.has("sync");
  const saved = sync ? null : await env.DONATIONS.get(INDEX);
  const items = saved ? JSON.parse(saved) : await rebuild(env);
  if (wantsAdmin) return json({ pending: items });
  // Public view: no ids or transaction refs.
  return json({
    pending: items.map((x) => ({ event: x.event, name: x.anon ? "Anonymous" : x.name, amount: x.amount, at: x.at }))
  });
}

export async function onRequestPost({ request, env }) {
  if (!env.DONATIONS) return json({ error: "Self-entry is not switched on yet. Please message the organiser." }, 503);
  let b;
  try { b = await request.json(); } catch { return json({ error: "Bad request" }, 400); }
  if (b.website) return json({ ok: true }); // bot honeypot

  const event = String(b.event || "").trim().slice(0, 80);
  const name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  const ref = String(b.ref || "").trim().slice(0, 30);
  const amount = Math.round(Number(b.amount));
  if (!event || !name || !(amount >= 1 && amount <= 100000)) {
    return json({ error: "Please enter your name and an amount between 1 and 1,00,000." }, 400);
  }

  // The match must exist on the site (live copy first, then the built file).
  let ev = null, checked = false;
  try {
    const live = await env.DONATIONS.get("data");
    const d = live ? JSON.parse(live) : await (await env.ASSETS.fetch(new URL("/data/events.json", request.url))).json();
    ev = (d.events || []).find((e) => e.id === event) || null;
    checked = true;
  } catch { /* if the check fails, still accept: organiser reviews everything */ }
  if (checked && !ev) return json({ error: "That match was not found." }, 400);

  // Not less than the per-player amount set for the match.
  const min = ev ? Math.round(Number(ev.perPlayer) || 0) : 0;
  if (min > 0 && amount < min) {
    return json({ error: `The minimum per player for this match is ₹${min.toLocaleString("en-IN")}.` }, 400);
  }

  const existing = await env.DONATIONS.list({ prefix: `p:${event}:`, limit: 300 });
  if (!existing.list_complete || existing.keys.length >= 300) {
    return json({ error: "Too many entries are waiting. Please try again later." }, 429);
  }

  const id = `p:${event}:${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const metadata = { event, name, amount, ref, anon: !!b.anon, at: new Date().toISOString() };
  await env.DONATIONS.put(id, "", { metadata });
  // The entry is saved; if this fails the organiser page's next sync picks it up.
  try { await rebuild(env, { add: { id, ...metadata } }); } catch {}
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id.startsWith("p:")) return json({ error: "bad id" }, 400);
  await env.DONATIONS.delete(id);
  try { await rebuild(env, { drop: id }); } catch {}
  return json({ ok: true });
}

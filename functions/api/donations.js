// Cloudflare Pages Function: /api/donations
// Contributors submit their own name + amount; entries wait in KV until the organiser approves them.
// Needs a KV namespace bound to this Pages project as DONATIONS.

const OWNER = "akash2171"; // GitHub account that owns the repo = organiser

const json = (o, status = 200) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });

// Organiser = whoever sends a valid GitHub token belonging to the repo owner.
async function isAdmin(request, env) {
  const auth = request.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/.test(auth)) return false;
  const r = await fetch("https://api.github.com/user", {
    headers: { Authorization: auth, Accept: "application/vnd.github+json", "User-Agent": "box-cricket-fund" }
  });
  if (!r.ok) return false;
  const u = await r.json();
  return String(u.login || "").toLowerCase() === (env.OWNER || OWNER).toLowerCase();
}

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

export async function onRequestGet({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  const wantsAdmin = !!request.headers.get("authorization");
  if (wantsAdmin && !(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);

  const items = (await listAll(env, "p:")).sort((a, b) => String(a.at).localeCompare(String(b.at)));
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

  // The match must exist on the site.
  try {
    const r = await env.ASSETS.fetch(new URL("/data/events.json", request.url));
    const d = await r.json();
    if (!(d.events || []).some((e) => e.id === event)) return json({ error: "That match was not found." }, 400);
  } catch { /* if the check fails, still accept: organiser reviews everything */ }

  const existing = await env.DONATIONS.list({ prefix: `p:${event}:`, limit: 300 });
  if (!existing.list_complete || existing.keys.length >= 300) {
    return json({ error: "Too many entries are waiting. Please try again later." }, 429);
  }

  const id = `p:${event}:${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  await env.DONATIONS.put(id, "", {
    metadata: { event, name, amount, ref, anon: !!b.anon, at: new Date().toISOString() }
  });
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  if (!env.DONATIONS) return json({ error: "not_configured" }, 503);
  if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!id.startsWith("p:")) return json({ error: "bad id" }, 400);
  await env.DONATIONS.delete(id);
  return json({ ok: true });
}

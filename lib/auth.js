// Shared helpers for Pages Functions.

const OWNER = "akash2171"; // GitHub account that owns the repo = organiser

export const json = (o, status = 200) =>
  new Response(JSON.stringify(o), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });

// Organiser = whoever sends a valid GitHub token belonging to the repo owner.
export async function isAdmin(request, env) {
  const auth = request.headers.get("authorization") || "";
  if (!/^Bearer\s+\S+$/.test(auth)) return false;
  const r = await fetch("https://api.github.com/user", {
    headers: { Authorization: auth, Accept: "application/vnd.github+json", "User-Agent": "box-cricket-fund" }
  });
  if (!r.ok) return false;
  const u = await r.json();
  return String(u.login || "").toLowerCase() === (env.OWNER || OWNER).toLowerCase();
}

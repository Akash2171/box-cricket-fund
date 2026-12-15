{
  const $ = (id) => document.getElementById(id);
  const PATH = "data/events.json";
  const LS = "bcf-admin";

  let cfg = { repo: "Akash2171/box-cricket-fund", branch: "main", token: "" };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(LS)) || {}); } catch {}
  const storeCfg = () => { try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch {} };

  let data = null;      // parsed events.json
  let sha = null;       // GitHub file version
  let editingId = null; // id of match in editor, null = new

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
  const money = (n) => (n < 0 ? "−" : "") + ((data && data.currency) || "₹") + Math.abs(Math.round(n)).toLocaleString("en-IN");
  const todayISO = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
  const parseDate = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
  const spentOf = (ev) => (ev.expenses || []).reduce((a, x) => a + num(x.amount), 0);

  // ---------- Toast ----------
  let toastT;
  const toast = (msg, err) => {
    const t = $("toast");
    t.textContent = msg;
    t.className = "toast on" + (err ? " err" : "");
    clearTimeout(toastT);
    toastT = setTimeout(() => (t.className = "toast" + (err ? " err" : "")), err ? 6000 : 3500);
  };

  // ---------- Views ----------
  const views = ["login", "app", "editor", "loading"];
  const show = (v) => {
    views.forEach((x) => ($(x).hidden = x !== v));
    $("logout").hidden = v === "login";
    window.scrollTo(0, 0);
  };

  // ---------- GitHub API ----------
  const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  const b64enc = (s) => {
    const b = new TextEncoder().encode(s);
    let bin = "";
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  async function gh(method, body) {
    const url = `https://api.github.com/repos/${cfg.repo}/contents/${PATH}` + (method === "GET" ? `?ref=${encodeURIComponent(cfg.branch)}` : "");
    let res;
    try {
      res = await fetch(url, {
        method,
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          ...(body ? { "Content-Type": "application/json" } : {})
        },
        body: body ? JSON.stringify(body) : undefined
      });
    } catch {
      throw new Error("Can't reach GitHub. Check your internet connection.");
    }
    if (res.ok) return res.json();
    if (res.status === 401) throw new Error("GitHub rejected the token. It may be wrong or expired — sign in again.");
    if (res.status === 403 || res.status === 404) throw new Error("This token can't access " + cfg.repo + ". Check it has this repository selected and Contents: Read and write.");
    if (res.status === 409 || res.status === 422) throw new Error("conflict");
    throw new Error("GitHub error " + res.status + ". Try again.");
  }

  async function fetchData() {
    const j = await gh("GET");
    sha = j.sha;
    data = JSON.parse(b64dec(j.content));
    data.events = data.events || [];
    data.events.forEach((ev, i) => { if (!ev.id) ev.id = (ev.date || "match") + "-" + i; });
  }

  // Always start from the latest file, apply the change, then save it.
  async function mutate(fn, message) {
    setBusy(true);
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        await fetchData();
        fn(data);
        try {
          const r = await gh("PUT", {
            message,
            content: b64enc(JSON.stringify(data, null, 2) + "\n"),
            sha,
            branch: cfg.branch
          });
          sha = r.content.sha;
          const live = await pushLive();
          toast(live ? "Saved ✓ Live on the site within seconds." : "Saved ✓ The public site updates in about a minute.");
          return true;
        } catch (e) {
          if (e.message !== "conflict" || attempt === 1) throw e;
        }
      }
    } catch (e) {
      toast(e.message === "conflict" ? "Someone else saved at the same time. Please try again." : e.message, true);
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Copy the latest data to the site's live store (Cloudflare KV) so it shows immediately.
  let liveText = "";
  async function pushLive() {
    const txt = JSON.stringify(data, null, 2) + "\n";
    if (txt === liveText) return true;
    try {
      const r = await fetch("/api/data", {
        method: "PUT",
        headers: { Authorization: `Bearer ${cfg.token}`, "content-type": "application/json" },
        body: txt
      });
      if (r.ok) liveText = txt;
      return r.ok;
    } catch {
      return false;
    }
  }

  const setBusy = (b) => document.querySelectorAll("button, input[type=submit]").forEach((x) => (x.disabled = b));

  // ---------- Sign in ----------
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    cfg.token = $("token").value.trim();
    cfg.repo = $("repo").value.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
    $("loginMsg").textContent = "Checking…";
    try {
      await fetchData();
      storeCfg();
      $("token").value = "";
      $("loginMsg").textContent = "";
      renderList();
      show("app");
      loadPending(true);
      loadVisits();
      pushLive();
      toast("Signed in ✓");
    } catch (err) {
      $("loginMsg").textContent = err.message === "conflict" ? "Unexpected error. Try again." : err.message;
    }
  });

  $("logout").addEventListener("click", () => {
    cfg.token = "";
    storeCfg();
    data = null;
    show("login");
    toast("Logged out");
  });

  // ---------- Match list ----------
  function renderList() {
    $("appTitle").textContent = data.groupName || "Matches";
    const today = parseDate(todayISO());
    const evs = [...data.events].sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const tr = evs.reduce((a, e) => a + num(e.raised), 0);
    const ts = evs.reduce((a, e) => a + spentOf(e), 0);
    $("summary").textContent = `${evs.length} match${evs.length === 1 ? "" : "es"} · raised ${money(tr)} · spent ${money(ts)} · balance ${money(tr - ts)}`;

    $("list").innerHTML = evs.length ? evs.map((ev, i) => {
      const d = parseDate(ev.date);
      const sp = spentOf(ev);
      const up = d >= today;
      return `<article class="item ${up ? "up" : ""}" style="animation-delay:${i * 50}ms" data-id="${esc(ev.id)}">
        <div class="date"><b>${d.getDate()}</b><span>${esc(d.toLocaleDateString("en-IN", { month: "short" }))}</span><small>${d.getFullYear()}</small></div>
        <div>
          <h3>${esc(ev.title || "Untitled match")}</h3>
          <p class="meta">${up ? "Upcoming" : "Completed"}${ev.time ? " · " + esc(ev.time) : ""}${ev.venue ? " · " + esc(ev.venue) : ""}</p>
          <p class="figs"><span>Raised <b>${money(num(ev.raised))}</b>${ev.contributors ? ` (${esc(ev.contributors)})` : ""}</span><span>Spent <b>${money(sp)}</b></span><span>Left <b class="${num(ev.raised) - sp < 0 ? "neg" : ""}">${money(num(ev.raised) - sp)}</b></span></p>
          <div class="acts">
            <button class="btn sm" type="button" data-act="pay">+ Payment</button>
            <button class="btn ghost sm" type="button" data-act="exp">+ Expense</button>
            <button class="btn ghost sm" type="button" data-act="edit">Edit</button>
          </div>
          <div class="qslot"></div>
        </div>
      </article>`;
    }).join("") : '<p class="empty">No matches yet. Tap “+ New match” to add the first one.</p>';

    $("g-name").value = data.groupName || "";
    $("g-tag").value = data.tagline || "";
    $("g-note").value = data.contactNote || "";
    $("g-cur").value = data.currency || "₹";
  }

  const quickForms = {
    pay: () => `<form class="quick" data-kind="pay">
        <label>Contributor name (optional, shown on site)<input name="name" type="text" maxlength="40"></label>
        <div class="row">
          <label>Amount received (₹)<input name="amount" type="number" min="1" inputmode="numeric" required></label>
          <label>People<input name="people" type="number" min="0" inputmode="numeric" value="1"></label>
        </div>
        <div class="acts"><button class="btn sm" type="submit">Add payment</button><button class="btn ghost sm" type="button" data-act="close">Cancel</button></div>
      </form>`,
    exp: () => `<form class="quick" data-kind="exp">
        <label>What was it for?<input name="item" type="text" required placeholder="Turf booking"></label>
        <div class="row">
          <label>Amount (₹)<input name="amount" type="number" min="1" inputmode="numeric" required></label>
          <label>Date<input name="date" type="date" value="${todayISO()}"></label>
        </div>
        <div class="acts"><button class="btn sm" type="submit">Add expense</button><button class="btn ghost sm" type="button" data-act="close">Cancel</button></div>
      </form>`
  };

  $("list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const item = b.closest(".item");
    const id = item.dataset.id;
    const slot = item.querySelector(".qslot");
    const act = b.dataset.act;
    if (act === "edit") return openEditor(id);
    if (act === "close") { slot.innerHTML = ""; return; }
    slot.innerHTML = quickForms[act]();
    const first = slot.querySelector("input");
    if (first) first.focus();
  });

  $("list").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const id = f.closest(".item").dataset.id;
    const v = Object.fromEntries(new FormData(f));
    let ok;
    if (f.dataset.kind === "pay") {
      ok = await mutate((d) => {
        const ev = d.events.find((x) => x.id === id);
        if (!ev) throw new Error("That match no longer exists.");
        ev.raised = num(ev.raised) + num(v.amount);
        ev.contributors = num(ev.contributors) + num(v.people);
        if (v.name && v.name.trim()) (ev.donors = ev.donors || []).push({ name: v.name.trim(), amount: num(v.amount), date: todayISO() });
      }, `Payment ${num(v.amount)} for ${id}`);
    } else {
      ok = await mutate((d) => {
        const ev = d.events.find((x) => x.id === id);
        if (!ev) throw new Error("That match no longer exists.");
        (ev.expenses = ev.expenses || []).push({ item: v.item.trim(), amount: num(v.amount), date: v.date || todayISO() });
      }, `Expense "${v.item.trim()}" ${num(v.amount)} for ${id}`);
    }
    if (ok) renderList();
  });

  $("groupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const vals = { groupName: $("g-name").value.trim(), tagline: $("g-tag").value.trim(), contactNote: $("g-note").value.trim(), currency: $("g-cur").value.trim() || "₹" };
    if (await mutate((d) => Object.assign(d, vals), "Update group details")) renderList();
  });

  // ---------- Editor ----------
  const fields = { title: "f-title", date: "f-date", time: "f-time", venue: "f-venue", fundraisingLink: "f-link", upiId: "f-upi", perPlayer: "f-per", target: "f-target", raised: "f-raised", contributors: "f-people", notes: "f-notes" };
  const numeric = ["perPlayer", "target", "raised", "contributors"];

  const expRow = (x = {}, kind = "exp") => {
    const div = document.createElement("div");
    div.className = "exp-row";
    if (x.anon) div.dataset.anon = "1";
    if (x.ref) div.dataset.ref = x.ref;
    div.innerHTML = `
      ${kind === "don"
        ? `<label>Name<input data-k="name" type="text" maxlength="40" value="${esc(x.name || "")}"></label>`
        : `<label>Item<input data-k="item" type="text" value="${esc(x.item || "")}" placeholder="Turf booking"></label>`}
      <label>Amount<input data-k="amount" type="number" min="0" inputmode="numeric" value="${esc(x.amount ?? "")}"></label>
      <label>Date<input data-k="date" type="date" value="${esc(x.date || "")}"></label>
      <button class="x" type="button" aria-label="Remove expense line">×</button>`;
    return div;
  };

  function openEditor(id) {
    editingId = id;
    const ev = id ? data.events.find((x) => x.id === id) : null;
    const last = [...data.events].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || {};
    const src = ev || { time: last.time || "", venue: last.venue || "", fundraisingLink: last.fundraisingLink || "", upiId: last.upiId || "", perPlayer: last.perPlayer || "", target: last.target || "" };
    $("edTitle").textContent = ev ? "Edit match" : "New match";
    for (const [k, fid] of Object.entries(fields)) $(fid).value = src[k] ?? "";
    $("expRows").innerHTML = "";
    (ev ? ev.expenses || [] : []).forEach((x) => $("expRows").appendChild(expRow(x)));
    $("donRows").innerHTML = "";
    (ev ? ev.donors || [] : []).forEach((x) => $("donRows").appendChild(expRow(x, "don")));
    $("delBtn").hidden = !ev;
    $("delBtn").classList.remove("armed");
    $("delBtn").textContent = "Delete match";
    show("editor");
    $("f-title").focus();
  }

  $("newBtn").addEventListener("click", () => openEditor(null));
  $("cancelEd").addEventListener("click", () => show("app"));
  $("addExp").addEventListener("click", () => {
    const r = expRow({ date: todayISO() });
    $("expRows").appendChild(r);
    r.querySelector("input").focus();
  });
  $("addDon").addEventListener("click", () => {
    const r = expRow({ date: todayISO() }, "don");
    $("donRows").appendChild(r);
    r.querySelector("input").focus();
  });
  ["expRows", "donRows"].forEach((id) => $(id).addEventListener("click", (e) => {
    if (e.target.closest(".x")) e.target.closest(".exp-row").remove();
  }));

  $("edForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const vals = {};
    for (const [k, fid] of Object.entries(fields)) {
      const v = $(fid).value.trim();
      vals[k] = numeric.includes(k) ? num(v) : v;
    }
    vals.expenses = [...$("expRows").querySelectorAll(".exp-row")]
      .map((r) => ({
        item: r.querySelector('[data-k="item"]').value.trim(),
        amount: num(r.querySelector('[data-k="amount"]').value),
        date: r.querySelector('[data-k="date"]').value
      }))
      .filter((x) => x.item || x.amount);
    vals.donors = [...$("donRows").querySelectorAll(".exp-row")]
      .map((r) => {
        const o = {
          name: r.querySelector('[data-k="name"]').value.trim(),
          amount: num(r.querySelector('[data-k="amount"]').value),
          date: r.querySelector('[data-k="date"]').value
        };
        if (r.dataset.anon) o.anon = true;
        if (r.dataset.ref) o.ref = r.dataset.ref;
        return o;
      })
      .filter((x) => x.name || x.amount);

    const id = editingId;
    const ok = await mutate((d) => {
      if (id) {
        const ev = d.events.find((x) => x.id === id);
        if (!ev) throw new Error("That match no longer exists.");
        Object.assign(ev, vals);
      } else {
        const slug = vals.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "match";
        let nid = `${vals.date}-${slug}`, n = 2;
        while (d.events.some((x) => x.id === nid)) nid = `${vals.date}-${slug}-${n++}`;
        d.events.unshift({ id: nid, ...vals });
      }
    }, (id ? "Update match " : "Add match ") + vals.title);
    if (ok) { renderList(); show("app"); }
  });

  $("delBtn").addEventListener("click", async () => {
    const b = $("delBtn");
    if (!b.classList.contains("armed")) {
      b.classList.add("armed");
      b.textContent = "Tap again to delete";
      setTimeout(() => { b.classList.remove("armed"); b.textContent = "Delete match"; }, 4000);
      return;
    }
    const id = editingId;
    const ok = await mutate((d) => { d.events = d.events.filter((x) => x.id !== id); }, "Delete match " + id);
    if (ok) { renderList(); show("app"); }
  });

  // ---------- Self-entered contributions waiting for approval ----------
  let pendingItems = [];
  let pendingLoadedOnce = false;
  const api = (method, q = "") =>
    fetch("/api/donations" + q, { method, cache: "no-store", headers: { Authorization: `Bearer ${cfg.token}` } });

  // Entries already approved/rejected here: never show them again, even if the server copy lags.
  const handled = new Set();

  async function loadVisits() {
    const el = $("visits");
    try {
      const r = await fetch("/api/visits", { cache: "no-store", headers: { Authorization: `Bearer ${cfg.token}` } });
      if (!r.ok) throw new Error();
      const v = await r.json();
      const n = (x) => Number(x).toLocaleString("en-IN");
      el.textContent = v.since
        ? `Visitors: ${n(v.visitors)} · Today: ${n(v.today)} · Counting since ${new Date(v.since + "T00:00").toLocaleDateString("en-IN", { dateStyle: "medium" })}`
        : "Visitors: none counted yet";
      el.hidden = false;
    } catch { el.hidden = true; }
  }

  // sync = rebuild the waiting list from the stored entries (limited per day, so not on every poll).
  async function loadPending(sync) {
    const note = $("pendNote");
    note.hidden = true;
    let r;
    try { r = await api("GET", sync === true ? "?sync=1" : ""); } catch { return; }
    if (r.status === 503 || r.status === 404 || r.status === 405) {
      $("pendingBox").hidden = true;
      note.hidden = false;
      note.textContent = "Contributors can't add their own names yet: the one-time Cloudflare KV setup is still needed (see README).";
      return;
    }
    if (r.status === 401) {
      $("pendingBox").hidden = true;
      note.hidden = false;
      note.textContent = "Could not load contributor entries: this token doesn't belong to the site owner's GitHub account.";
      return;
    }
    if (!r.ok) return;
    const before = new Set(pendingItems.map((p) => p.id));
    pendingItems = ((await r.json()).pending || []).filter((p) => !handled.has(p.id));
    const fresh = pendingItems.filter((p) => !before.has(p.id));
    if (pendingLoadedOnce && fresh.length) {
      toast(fresh.length === 1 ? `New contribution waiting: ${fresh[0].name} · ${money(num(fresh[0].amount))}` : `${fresh.length} new contributions waiting`);
    }
    pendingLoadedOnce = true;
    document.title = (pendingItems.length ? `(${pendingItems.length}) ` : "") + "Organiser – Box Cricket Fund";
    $("pendingBox").hidden = !pendingItems.length;
    const title = (eid) => (data.events.find((e) => e.id === eid) || {}).title || "Unknown match";
    $("pending").innerHTML = pendingItems.map((p) => `
      <div class="pitem" data-pid="${esc(p.id)}">
        <div>
          <div><b>${esc(p.name)}</b>${p.anon ? ' <span class="muted">(wants to be shown as Anonymous)</span>' : ""}<b class="amt">${money(num(p.amount))}</b></div>
          <p>${esc(title(p.event))} · ${esc(new Date(p.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }))}${p.ref ? " · UPI ref " + esc(p.ref) : ""}</p>
        </div>
        <div class="acts">
          <button class="btn sm" type="button" data-pact="ok">Approve</button>
          <button class="btn ghost sm" type="button" data-pact="no">Reject</button>
        </div>
      </div>`).join("");
  }

  $("refreshPend").addEventListener("click", () => loadPending(true));

  // Watch for new self-entered contributions while the organiser page is open.
  let polls = 0;
  setInterval(() => {
    if (!document.hidden && cfg.token && data && $("app").hidden === false) loadPending(++polls % 15 === 0);
  }, 20000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && cfg.token && data) loadPending();
  });

  $("pending").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-pact]");
    if (!b) return;
    const p = pendingItems.find((x) => x.id === b.closest(".pitem").dataset.pid);
    if (!p) return;
    if (b.dataset.pact === "ok") {
      const ok = await mutate((d) => {
        const ev = d.events.find((x) => x.id === p.event);
        if (!ev) throw new Error("That match no longer exists — reject this entry instead.");
        ev.raised = num(ev.raised) + num(p.amount);
        ev.contributors = num(ev.contributors) + 1;
        const donor = { name: p.name, amount: num(p.amount), date: String(p.at).slice(0, 10) };
        if (p.anon) donor.anon = true;
        if (p.ref) donor.ref = p.ref;
        (ev.donors = ev.donors || []).push(donor);
      }, `Approve contribution ${num(p.amount)} from ${p.name}`);
      if (!ok) return;
      handled.add(p.id);
      renderList();
    }
    try {
      const r = await api("DELETE", "?id=" + encodeURIComponent(p.id));
      if (!r.ok) throw new Error();
      handled.add(p.id);
      if (b.dataset.pact === "no") toast("Entry rejected");
    } catch {
      toast(b.dataset.pact === "ok" ? "Approved, but couldn't clear the waiting entry. If it shows again after a reload, tap Reject on it." : "Couldn't reject the entry. Please try again.", true);
    }
    loadPending();
  });

  // ---------- Start ----------
  (async () => {
    $("repo").value = cfg.repo;
    if (!cfg.token) return show("login");
    show("loading");
    try {
      await fetchData();
      renderList();
      show("app");
      loadPending(true);
      loadVisits();
      pushLive(); // keep the live copy in step with GitHub (e.g. after a direct edit there)
    } catch (e) {
      $("loginMsg").textContent = e.message;
      show("login");
    }
  })();
}

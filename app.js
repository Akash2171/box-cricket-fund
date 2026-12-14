{
  const $ = (id) => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));

  // Only allow http(s) and upi: links to be rendered as buttons.
  const safeUrl = (u) => (/^(https?:|upi:)/i.test(String(u || "").trim()) ? String(u).trim() : "");

  // "YYYY-MM-DD" as a local date (not UTC).
  const parseDate = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };
  // Start of the match: date plus the first "7:00 AM" style time found.
  const startOf = (ev) => {
    const d = parseDate(ev.date);
    const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i.exec(ev.time || "");
    if (m) d.setHours((+m[1] % 12) + (/pm/i.test(m[3]) ? 12 : 0), +(m[2] || 0));
    return d;
  };

  if (reduce) {
    document.querySelectorAll(".scene animate, .scene animateMotion, .scene animateTransform").forEach((a) => a.remove());
    const ball = $("ball");
    if (ball) ball.setAttribute("transform", "translate(160 150)");
  }

  async function init() {
    let data;
    try {
      const res = await fetch("data/events.json", { cache: "no-store" });
      data = await res.json();
    } catch (e) {
      $("next").innerHTML = '<p class="empty">Could not load event data. Check that data/events.json is valid JSON.</p>';
      return;
    }

    const cur = data.currency || "₹";
    const money = (n) => (n < 0 ? "−" : "") + cur + Math.abs(Math.round(Number(n) || 0)).toLocaleString("en-IN");
    const fmtDate = (iso, opts) => parseDate(iso).toLocaleDateString("en-IN", opts || { weekday: "short", day: "numeric", month: "short", year: "numeric" });

    const name = data.groupName || "Box Cricket Fund";
    document.title = name;
    $("groupName").textContent = name;
    $("logoName").textContent = name;
    $("tagline").textContent = data.tagline || "";
    $("contactNote").textContent = data.contactNote || "";

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const events = (data.events || []).map((ev) => {
      const expenses = ev.expenses || [];
      const spent = expenses.reduce((a, x) => a + Number(x.amount || 0), 0);
      const raised = Number(ev.raised || 0);
      return { ...ev, expenses, spent, raised, balance: raised - spent, isUpcoming: parseDate(ev.date) >= today };
    });

    const upcoming = events.filter((e) => e.isUpcoming).sort((a, b) => a.date.localeCompare(b.date));
    const past = events.filter((e) => !e.isUpcoming).sort((a, b) => b.date.localeCompare(a.date));

    // ---- Totals ----
    const tr = events.reduce((a, e) => a + e.raised, 0);
    const ts = events.reduce((a, e) => a + e.spent, 0);
    $("totalRaised").dataset.count = tr;
    $("totalSpent").dataset.count = ts;
    $("totalBalance").dataset.count = tr - ts;
    const used = tr ? Math.min(100, Math.round((ts / tr) * 100)) : 0;
    $("ringPct").dataset.count = used;
    $("ring").style.setProperty("--to", used);

    // ---- Payment buttons ----
    const payButtons = (ev) => {
      const link = safeUrl(ev.fundraisingLink);
      const upiLink = ev.upiId
        ? `upi://pay?pa=${encodeURIComponent(ev.upiId)}&pn=${encodeURIComponent(name)}` +
          (ev.perPlayer ? `&am=${encodeURIComponent(ev.perPlayer)}` : "") + "&cu=INR"
        : "";
      return `<div class="cta">
        ${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Contribute${ev.perPlayer ? " " + money(ev.perPlayer) : ""}</a>` : ""}
        ${upiLink ? `<a class="btn ghost" href="${esc(upiLink)}">Pay by UPI app</a>` : ""}
        <button class="btn ghost" type="button" data-give="${esc(ev.id)}">I've paid – add my name</button>
        ${ev.upiId ? `<span class="upi">UPI ID <code>${esc(ev.upiId)}</code><button class="btn ghost sm" type="button" data-copy="${esc(ev.upiId)}">Copy</button></span>` : ""}
      </div>`;
    };

    // ---- "I've paid" self-entry form ----
    const giveForm = (ev) => `
      <form class="give" data-ev="${esc(ev.id)}" hidden>
        <p class="ghint">Paid already? Add your name so the organiser can confirm it and it shows on this page.</p>
        <div class="grow">
          <label>Your name<input name="name" type="text" maxlength="40" required autocomplete="name"></label>
          <label>Amount paid (${esc(cur)})<input name="amount" type="number" min="1" max="100000" inputmode="numeric" required value="${esc(ev.perPlayer || "")}"></label>
        </div>
        <label><span>UPI transaction ID <span class="muted">(optional, helps the organiser match it)</span></span><input name="ref" type="text" maxlength="30" autocomplete="off"></label>
        <label class="chk"><input name="anon" type="checkbox"> Show me as “Anonymous” on the site</label>
        <input name="website" class="hp" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
        <div class="cta"><button class="btn" type="submit">Submit</button><button class="btn ghost" type="button" data-close-give>Cancel</button></div>
        <p class="fmsg" role="status"></p>
      </form>`;

    // ---- Hero: next match + countdown ----
    const nx = upcoming[0];
    if (nx) {
      $("next").innerHTML = `
        <span class="pill"><i class="live"></i>Next match</span>
        <h2>${esc(nx.title)}</h2>
        <p>${esc(fmtDate(nx.date))}${nx.time ? " · " + esc(nx.time) : ""}</p>
        ${nx.venue ? `<p>${esc(nx.venue)}</p>` : ""}
        <div id="cdBox"></div>
        ${payButtons(nx)}`;
      const target = startOf(nx).getTime();
      const units = [["d", "days", 86400000], ["h", "hours", 3600000], ["m", "mins", 60000], ["s", "secs", 1000]];
      const box = $("cdBox");
      let prev = {};
      const tick = () => {
        let diff = target - Date.now();
        if (diff <= 0) {
          box.innerHTML = '<p class="matchday">It\'s match day!</p>';
          clearInterval(timer);
          return;
        }
        if (!box.firstElementChild || !box.firstElementChild.classList.contains("cd")) {
          box.innerHTML = '<div class="cd">' + units.map(([k, l]) => `<div><b id="cd-${k}">00</b><span>${l}</span></div>`).join("") + "</div>";
        }
        for (const [k, , ms] of units) {
          const v = String(Math.floor(diff / ms)).padStart(2, "0");
          diff %= ms;
          if (prev[k] !== v) {
            const el = $("cd-" + k);
            el.textContent = v;
            if (!reduce && prev[k] !== undefined) { el.classList.remove("tick"); void el.offsetWidth; el.classList.add("tick"); }
            prev[k] = v;
          }
        }
      };
      const timer = setInterval(tick, 1000);
      tick();
    } else {
      $("next").innerHTML = '<span class="pill">No match scheduled</span><p style="margin-top:10px">The next box cricket date will appear here. Check back soon.</p>';
    }

    // ---- Match cards ----
    const card = (ev, i) => {
      const pct = ev.target ? Math.min(100, Math.round((ev.raised / ev.target) * 100)) : 0;
      const rows = ev.expenses.length
        ? ev.expenses.map((x, j) => `<tr style="--i:${j}"><td>${esc(x.item)}</td><td>${x.date ? esc(fmtDate(x.date, { day: "numeric", month: "short" })) : ""}</td><td class="amt">${money(x.amount)}</td></tr>`).join("")
        : '<tr><td colspan="3" class="empty">No expenses recorded yet.</td></tr>';
      const d = parseDate(ev.date);
      return `
      <article class="card reveal ${ev.isUpcoming ? "up" : ""}" style="--i:${i}">
        <div class="date"><b>${d.getDate()}</b><span>${esc(d.toLocaleDateString("en-IN", { month: "short" }))}</span><small>${esc(d.toLocaleDateString("en-IN", { weekday: "short" }))}</small></div>
        <div>
          <div class="top">
            <h3>${esc(ev.title)}</h3>
            <span class="tag ${ev.isUpcoming ? "" : "done"}">${ev.isUpcoming ? "Upcoming" : "Completed"}</span>
          </div>
          <p class="meta">${ev.time ? esc(ev.time) : ""}${ev.time && ev.venue ? " · " : ""}${esc(ev.venue || "")}</p>
          ${ev.notes ? `<p class="notes">${esc(ev.notes)}</p>` : ""}
          <div class="money">
            <div><span>Raised${ev.contributors ? ` · ${esc(ev.contributors)} people` : ""}</span><b data-count="${ev.raised}">${money(0)}</b></div>
            <div><span>Spent</span><b data-count="${ev.spent}">${money(0)}</b></div>
            <div><span>Balance</span><b class="${ev.balance < 0 ? "neg" : ""}" data-count="${ev.balance}">${money(0)}</b></div>
          </div>
          ${ev.target ? `<div class="prog" role="progressbar" aria-label="Raised towards target" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="--w:${pct}%"></i></div>
            <p class="plabel">${money(ev.raised)} of ${money(ev.target)} target · ${pct}%</p>` : ""}
          ${ev.isUpcoming ? payButtons(ev) + giveForm(ev) : ""}
          <details class="donors" data-ev="${esc(ev.id)}">
            <summary>Contributors · <span class="dcount">${(ev.donors || []).length}</span></summary>
            <ul class="dl">${(ev.donors || []).map((p, j) => `<li style="--i:${j}"><span>${esc(p.anon ? "Anonymous" : p.name)}</span><b>${money(p.amount)}</b></li>`).join("")}</ul>
            <ul class="dl pend"></ul>
            ${(ev.donors || []).length ? "" : '<p class="empty dnone">No names added yet.</p>'}
          </details>
          <details>
            <summary>Where the money went · ${ev.expenses.length} item${ev.expenses.length === 1 ? "" : "s"}</summary>
            <table>
              <thead><tr><th>Item</th><th>Date</th><th class="amt">Amount</th></tr></thead>
              <tbody>${rows}</tbody>
              <tfoot><tr><td colspan="2">Total spent</td><td class="amt">${money(ev.spent)}</td></tr></tfoot>
            </table>
          </details>
        </div>
      </article>`;
    };

    $("upcoming").innerHTML = upcoming.length ? upcoming.map(card).join("") : '<p class="empty">No match scheduled right now. Check back soon!</p>';
    $("past").innerHTML = past.length ? past.map(card).join("") : '<p class="empty">No past matches yet.</p>';

    // ---- Raised vs spent bars ----
    const chrono = [...events].sort((a, b) => a.date.localeCompare(b.date));
    const maxR = Math.max(1, ...chrono.map((e) => Math.max(e.raised, e.spent)));
    $("bars").innerHTML = chrono.length
      ? chrono.map((e, i) => {
          const w = (Math.max(e.raised, e.spent) / maxR) * 100;
          const s = e.raised ? Math.min(100, (e.spent / Math.max(e.raised, e.spent)) * 100) : 100;
          return `<div class="brow">
            <div class="lbl"><b>${esc(fmtDate(e.date, { day: "numeric", month: "short", year: "numeric" }))}</b><span>${esc(e.title)}</span></div>
            <div class="track" style="--w:${w.toFixed(1)}%;--s:${s.toFixed(1)}%;--i:${i}"><div class="sp"></div><div class="bal"></div></div>
            <div class="val">Raised ${money(e.raised)} · <span class="s">spent ${money(e.spent)}</span> · <span class="b">${e.balance < 0 ? "over by " + money(-e.balance) : "left " + money(e.balance)}</span></div>
          </div>`;
        }).join("")
      : '<p class="empty">Nothing to show yet.</p>';

    // ---- Entries waiting for the organiser's confirmation ----
    const loadPending = async () => {
      let pending = [];
      try {
        const r = await fetch("/api/donations", { cache: "no-store" });
        if (!r.ok) return;
        pending = (await r.json()).pending || [];
      } catch { return; }
      document.querySelectorAll("details.donors").forEach((box) => {
        const ev = events.find((e) => e.id === box.dataset.ev);
        const mine = pending.filter((p) => p.event === box.dataset.ev);
        box.querySelector(".pend").innerHTML = mine.map((p) =>
          `<li class="wait"><span>${esc(p.name)} <em>awaiting confirmation</em></span><b>${money(p.amount)}</b></li>`).join("");
        box.querySelector(".dcount").textContent = ((ev && ev.donors) || []).length + mine.length;
        const none = box.querySelector(".dnone");
        if (none) none.hidden = mine.length > 0;
      });
    };
    loadPending();

    document.addEventListener("click", (e) => {
      const open = e.target.closest("[data-give]");
      if (open) {
        const f = document.querySelector(`#upcoming form.give[data-ev="${CSS.escape(open.dataset.give)}"]`);
        if (!f) return;
        f.hidden = false;
        f.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
        setTimeout(() => f.querySelector("input[name=name]").focus({ preventScroll: true }), 350);
        return;
      }
      const close = e.target.closest("[data-close-give]");
      if (close) close.closest("form.give").hidden = true;
    });

    document.addEventListener("submit", async (e) => {
      const f = e.target.closest("form.give");
      if (!f) return;
      e.preventDefault();
      const msg = f.querySelector(".fmsg");
      const btn = f.querySelector("button[type=submit]");
      const v = Object.fromEntries(new FormData(f));
      btn.disabled = true;
      msg.className = "fmsg";
      msg.textContent = "Sending…";
      try {
        const r = await fetch("/api/donations", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ event: f.dataset.ev, name: v.name, amount: v.amount, ref: v.ref, anon: !!v.anon, website: v.website })
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Could not send. Please message the organiser.");
        f.reset();
        msg.className = "fmsg ok";
        msg.textContent = "Thank you! Your name will appear once the organiser confirms the payment.";
        loadPending();
      } catch (err) {
        msg.className = "fmsg err";
        msg.textContent = err.message.includes("fetch") ? "Could not send. Check your connection and try again." : err.message;
      } finally {
        btn.disabled = false;
      }
    });

    // ---- Count-up + reveal on scroll ----
    const countUp = (el) => {
      const to = Number(el.dataset.count) || 0;
      const fmt = el.dataset.fmt === "pct" ? (n) => Math.round(n) + "%" : money;
      if (reduce) { el.textContent = fmt(to); return; }
      const t0 = performance.now(), dur = 1400;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur);
        el.textContent = fmt(to * (1 - (1 - k) ** 3));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };

    const show = (el) => {
      el.classList.add("in");
      el.querySelectorAll("[data-count]").forEach(countUp);
    };
    const reveals = document.querySelectorAll(".reveal");
    if (reduce || !("IntersectionObserver" in window)) {
      reveals.forEach(show);
    } else {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          show(e.target);
          io.unobserve(e.target);
        }
      }, { threshold: 0.12 });
      reveals.forEach((el) => io.observe(el));
    }

    $("updated").textContent = "Figures as of " + new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
  }

  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-copy]");
    if (!btn) return;
    try {
      await navigator.clipboard.writeText(btn.dataset.copy);
      btn.textContent = "Copied!";
    } catch {
      btn.textContent = "Copy failed";
    }
    setTimeout(() => (btn.textContent = "Copy"), 1500);
  });

  init();
}

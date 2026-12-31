/* The One — all-weather handicaps: fastest exact C&D horse */
(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const els = {
    app: $("#app"),
    tabs: $("#dateTabs"),
    prev: $("#prevDate"),
    next: $("#nextDate"),
    refresh: $("#refreshBtn"),
  };
  const state = { index: null, date: null, day: null, season: null, previews: {} };
  const BANK_KEY = "theone.bankOverrides.v1";
  let bankMem = {};

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
  const round2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  const money = (v) => {
    const n = Number(v) || 0;
    return (n < 0 ? "−" : "") + "£" + Math.abs(n).toFixed(2);
  };
  const signedMoney = (v) => {
    const n = Number(v) || 0;
    return (n > 0 ? "+" : n < 0 ? "−" : "") + "£" + Math.abs(n).toFixed(2);
  };
  function ordinal(n) {
    n = Number(n);
    if (!n) return "";
    if (n % 100 >= 11 && n % 100 <= 13) return n + "th";
    return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  }
  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function longDate(iso) {
    const parts = String(iso || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some((x) => !x)) return iso || "";
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  }
  function tabDate(iso) {
    const parts = String(iso || "").split("-").map(Number);
    if (parts.length !== 3) return iso || "";
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    return dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  }
  function toast(msg) {
    document.querySelectorAll(".toast").forEach((x) => x.remove());
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2400);
  }
  async function fetchJSON(path) {
    const res = await fetch(path + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  /* ---------- local editable bank (per date) ---------- */
  function loadOverrides() {
    try {
      const raw = localStorage.getItem(BANK_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) { return { ...bankMem }; }
  }
  function saveOverride(date, amount) {
    const all = loadOverrides();
    if (amount == null) delete all[date];
    else all[date] = round2(amount);
    bankMem = all;
    try { localStorage.setItem(BANK_KEY, JSON.stringify(all)); } catch (_) {}
  }
  function effectiveBank(day) {
    const b = (day && day.bank) || {};
    const overrides = loadOverrides();
    const custom = Object.prototype.hasOwnProperty.call(overrides, day && day.date);
    if (!custom) {
      return {
        open: Number(b.open) || 0, now: Number(b.now) || 0, pl: Number(b.pl) || 0,
        unit: Number(b.unit ?? round2((Number(b.open) || 0) * 0.01)),
        staked: Number(b.staked) || 0, returned: Number(b.returned) || 0,
        pending: Number(b.pending) || 0, wins: Number(b.wins) || 0,
        places: Number(b.places) || 0, losses: Number(b.losses) || 0,
        actual_bets: Number(b.actual_bets) || 0, proxy_bets: Number(b.proxy_bets) || 0,
        start: b.start || "", start_amt: Number(b.start_amt) || 0, custom: false,
      };
    }
    const open = Number(overrides[day.date]) || 0;
    const unit = round2(open * 0.01);
    let staked = 0, returned = 0, pl = 0, pending = 0;
    let wins = 0, places = 0, losses = 0, actual = 0, proxy = 0;
    for (const p of day.picks || []) {
      if (p.res === "NR") continue;
      const stake = round2(unit);
      staked = round2(staked + stake);
      if (p.res === "PENDING") { pending++; continue; }
      const mult = Number(p.pp_mult) || 0;
      const ret = round2(stake * mult);
      returned = round2(returned + ret);
      pl = round2(pl + ret - stake);
      if (p.pp_source === "actual") actual++; else proxy++;
      if (p.res === "WIN") wins++;
      else if (p.res === "PLACE") places++;
      else losses++;
    }
    return {
      open, now: round2(open + pl), pl, unit,
      staked, returned, pending, wins, places, losses,
      actual_bets: actual, proxy_bets: proxy,
      start: b.start || "", start_amt: Number(b.start_amt) || 0, custom: true,
    };
  }

  function resultBadge(p) {
    if (p.res === "PENDING") return `<span class="resbox pending" title="Awaiting result">—</span>`;
    if (p.res === "NR") return `<span class="resbox nr" title="Non-runner · stake refunded">NR</span>`;
    if (p.res === "WIN") return `<span class="resbox r1" title="Won">WON</span>`;
    if (p.res === "PLACE") return `<span class="resbox r2" title="Placed">${esc(ordinal(p.pos))}</span>`;
    return `<span class="resbox lose" title="Unplaced">LOST</span>`;
  }

  function renderBank(day, b) {
    const pl = Number(b.pl) || 0;
    const cls = pl > 0 ? "up" : pl < 0 ? "dn" : "";
    const chip = (txt) => `<span class="bank-chip">${txt}</span>`;
    const record = `${b.wins || 0}W · ${b.places || 0}P · ${b.losses || 0}L`;
    const bankVal = Number(b.open) || 0;
    return `
<section class="bankcard" aria-label="Rolling bank">
  <div class="bank-head">
    <div>
      <div class="bank-label">${b.custom ? "My bank" : "Bank"} · 1% of opening bank per pick · Bet365 Position Payout${b.custom ? " (custom)" : ""}</div>
      <div class="bank-amount"><span>${money(b.open)}</span><i>→</i><b>${money(b.now)}</b></div>
    </div>
    <span class="bank-pl ${cls}">${pl >= 0 ? "+" : ""}${money(pl)} ${state.date === todayISO() ? "today" : "day"}</span>
  </div>
  <div class="bank-set">
    <label for="bankInput">Bank for this day £</label>
    <input id="bankInput" type="number" inputmode="decimal" step="0.01" min="0.01" value="${bankVal.toFixed(2)}" aria-label="My bank for this day">
    <button type="button" id="bankApply" class="bank-btn">Set</button>
    ${b.custom ? `<button type="button" id="bankReset" class="bank-btn ghost">App bank</button>` : ""}
  </div>
  <div class="bank-note">${b.custom
    ? "Custom bank saved on this device — 1% per pick, stakes and PP returns recalculated."
    : "Using the app bank — enter your own bank to vary/withdraw and recalculate 1% per pick on this device."}</div>
  <div class="bank-chips">
    ${chip(`1% = <b>${money(b.unit)}</b> per pick`)}
    ${chip(`staked <b>${money(b.staked)}</b>`)}
    ${chip(`returned <b>${money(b.returned)}</b>`)}
    ${chip(`<b>${record}</b>`)}
    ${(b.actual_bets || b.proxy_bets) ? chip(`PP <b>${b.actual_bets}</b> actual${b.proxy_bets ? ` · <b>${b.proxy_bets}</b> proxy` : ""}`) : ""}
    ${b.pending ? chip(`<b>${b.pending}</b> pending`) : ""}
    ${chip(`since ${esc(b.start || "")} · ${money(b.start_amt || 0)} start`)}
  </div>
</section>`;
  }

  function renderSeason() {
    const s = state.season;
    if (!s || !s.days) return "";
    const chip = (txt) => `<span class="chip">${txt}</span>`;
    return `
<details class="season">
  <summary>Season · since ${esc(s.start || "")}</summary>
  <div class="chips">
    ${chip(`<b>${s.picks || 0}</b> picks`)}
    ${chip(`<b>${s.settled || 0}</b> settled`)}
    ${chip(`<b>${s.wins || 0}</b>W · <b>${s.places || 0}</b>P · <b>${s.losses || 0}</b>L`)}
    ${chip(`P/L <b>${signedMoney(s.pl || 0)}</b>`)}
    ${chip(`ROI <b>${Number(s.roi_pct || 0).toFixed(1)}%</b>`)}
    ${chip(`bank <b>${money(s.bank_now || 0)}</b>`)}
  </div>
  <div class="season-foot">Paper record: £10 start, 1% of the day's opening bank per pick, Bet365 PP actual where captured else 80% proxy. Custom bank boxes on your phone do not change this published season bank.</div>
</details>`;
  }

  function ppLine(p, stake) {
    const mults = p.pp_mults || [];
    if (!mults.length || stake == null) return "";
    const cls = p.pp_source === "actual" ? "actual" : "proxy";
    const label = p.pp_source === "actual" ? "PP actual" : "PP proxy";
    const bits = mults.map((m, i) => `${ordinal(i + 1)} ${money(round2(Number(stake) * Number(m)))}`).join(" · ");
    return `<div class="pp-line ${cls}">${label}: ${bits}</div>`;
  }

  function previewLink(p) {
    if (!p.race_id && !p.time) return "";
    const key = `${state.date}|${String(p.meeting || "").toLowerCase()}|${p.time}`;
    const pv = state.previews && state.previews[key];
    if (!pv) return "";
    return `<a class="preview-link" href="preview.html?r=${encodeURIComponent(pv.id)}">▣ Animated race preview <span>clock · form · video archive →</span></a>`;
  }

  function renderPick(p, bank) {
    const custom = !!bank.custom;
    const isNr = p.res === "NR";
    const stake = isNr ? null : (custom ? round2(bank.unit) : p.stake);
    let ret = p.return;
    let pnl = p.pnl;
    if (custom && !isNr && p.res !== "PENDING" && p.pp_mult != null && stake != null) {
      ret = round2(stake * Number(p.pp_mult));
      pnl = round2(ret - stake);
    }
    const stakeChip = stake != null ? `<span class="stake" title="1% of the day's opening bank">${money(stake)}</span>` : "";
    const retChip = ret != null && Number(ret) > 0
      ? `<span class="ret" title="Position Payout return">↩ ${money(ret)}</span>` : "";
    const pnlChip = pnl != null
      ? `<span class="pnl ${pnl > 0 ? "up" : pnl < 0 ? "dn" : ""}" title="Settled P/L">${signedMoney(pnl)}</span>` : "";
    const modelMode = p.pick_mode === "model";
    const gap = p.gap_to_second_s != null ? `${Number(p.gap_to_second_s).toFixed(2)}s clear of 2nd` : (p.timed_runners === 1 ? "only timed runner" : "");
    const cdNote = p.time_date ? ` · set ${esc(p.time_date)}` : "";
    const winsNote = p.cd_wins != null ? ` · ${p.cd_wins} C&D win${p.cd_wins === 1 ? "" : "s"}` : "";
    const pickClock = p.clock_exact && p.time_txt
      ? `Exact C&D for the pick: ${esc(p.time_txt)}${p.cd_wins ? ` · ${p.cd_wins} C&D win${p.cd_wins === 1 ? "" : "s"}` : ""}${p.time_date ? ` · set ${esc(p.time_date)}` : ""}`
      : "No exact C&D clock for the pick";
    const fastestClock = p.fastest_clock_horse
      ? `Fastest exact C&D: ${esc(p.fastest_clock_horse)} ${esc(p.fastest_clock_time_txt || "")}${p.fastest_clock_odds ? ` (${esc(p.fastest_clock_odds)})` : ""}${p.fastest_clock_model_pos ? ` · model #${esc(p.fastest_clock_model_pos)}` : ""}`
      : "No runner has an exact C&D clock in this race";
    const metaBits = [
      p.distance ? `${esc(p.distance)}` : "",
      p.surface ? `${esc(String(p.surface).toLowerCase())}` : "",
      p.going ? `${esc(p.going)}` : "",
      p.field_size ? `${p.field_size} ran` : "",
      p.places ? `${p.places} PP places` : "",
    ].filter(Boolean).join(" · ");
    const pp = p.res === "PENDING" ? ppLine(p, stake) : "";
    return `
<article class="pick">
  <div class="race-head">
    <span class="race-time">${esc(p.time)}</span>
    <span class="race-meet">${esc(p.meeting)}</span>
    <span class="race-meta">${metaBits}</span>
  </div>
  <div class="race-title">${esc(p.race || "")}</div>
  <div class="pick-body">
    <div class="horse-line">
      <span class="horse-name">${esc(p.horse)}</span>
      ${p.odds ? `<span class="odds">${esc(p.odds)}</span>` : ""}
      ${stakeChip}
      ${resultBadge(p)}
      ${retChip}
      ${pnlChip}
    </div>
    ${modelMode ? `
    <div class="time-line">
      <span class="time-big">${p.model_rating != null ? Number(p.model_rating).toFixed(0) + " rating" : "Model top pick"}</span>
      <span class="time-sub">${p.model_win_pct != null ? Number(p.model_win_pct).toFixed(1) + "% win chance" : ""} · The One pick</span>
    </div>
    ${p.model_writeup ? `<div class="meta-line">${esc(p.model_writeup)}</div>` : ""}
    <div class="meta-line">${pickClock}</div>
    <div class="meta-line">${fastestClock}</div>` : `
    <div class="time-line">
      <span class="time-big">${esc(p.time_txt || "")}</span>
      ${gap ? `<span class="time-sub">${esc(gap)}</span>` : ""}
    </div>
    <div class="meta-line">Exact C&D${winsNote}${cdNote}</div>`}
    <div class="meta-line">${esc(p.trainer || "")}${p.jockey ? ` / ${esc(p.jockey)}` : ""}</div>
    <div class="stake-line">${isNr ? "Non-runner — stake refunded"
      : `${custom ? "£" + Number(bank.unit).toFixed(2) : (p.stake != null ? money(p.stake) : "1%")} stake · 1% of bank`}</div>
    ${pp}
    ${previewLink(p)}
  </div>
</article>`;
  }

  function render() {
    const day = state.day;
    if (!day) {
      els.app.innerHTML = `<div class="empty"><h2>No data</h2><p>No day file for ${esc(state.date || "")}.</p></div>`;
      return;
    }
    const b = effectiveBank(day);
    const c = day.counts || {};
    const picks = day.picks || [];
    els.app.innerHTML = `
<section class="card summary">
  <div>
    <div class="day-title">${esc(longDate(day.date))}</div>
    <div class="chips">
      <span class="chip green"><b>${picks.length}</b> pick${picks.length === 1 ? "" : "s"}</span>
      <span class="chip"><b>${day.race_count || 0}</b> AW handicaps checked</span>
      <span class="chip"><b>${c.pending || b.pending || 0}</b> pending</span>
    </div>
  </div>
</section>
${renderBank(day, b)}
${renderSeason()}
<h3 class="race-title" style="padding:2px 2px 6px;font-weight:800;letter-spacing:.08em;text-transform:uppercase">Selections · fastest exact C&amp;D</h3>
${picks.length ? picks.map((p) => renderPick(p, b)).join("")
  : `<div class="card no-picks">No qualifiers today. A race only qualifies when at least one runner has an exact course-and-distance time; the fastest time wins.</div>`}
`;
  }

  function renderTabs() {
    const dates = ((state.index && state.index.dates) || []);
    els.tabs.innerHTML = dates.map((d) =>
      `<button type="button" class="day-tab ${d === state.date ? "on" : ""}" data-date="${esc(d)}">${d === todayISO() ? "Today" : esc(tabDate(d))}</button>`
    ).join("");
    const asc = [...dates].sort();
    const i = asc.indexOf(state.date);
    els.prev.disabled = i <= 0;
    els.next.disabled = i < 0 || i >= asc.length - 1;
  }

  async function selectDate(d) {
    state.date = d;
    renderTabs();
    els.app.innerHTML = `<div class="loading"><div class="spinner"></div><p>Loading ${esc(d)}…</p></div>`;
    try {
      state.day = await fetchJSON(`data/${d}.json`);
    } catch (e) {
      state.day = null;
      els.app.innerHTML = `<div class="empty"><h2>No data</h2><p>No file for ${esc(d)} yet.</p></div>`;
      return;
    }
    render();
  }

  async function init(quiet) {
    if (!quiet) els.app.innerHTML = `<div class="loading"><div class="spinner"></div><p>Loading The One…</p></div>`;
    try {
      state.index = await fetchJSON("data/index.json");
    } catch (e) {
      state.index = { dates: [todayISO()], latest: todayISO() };
    }
    try { state.season = await fetchJSON("data/season.json"); } catch (e) { state.season = null; }
    try {
      const pv = await fetchJSON("data/previews/index.json");
      const map = {};
      for (const item of (pv.previews || [])) {
        map[`${item.date}|${String(item.meeting || "").toLowerCase()}|${item.time}`] = item;
      }
      state.previews = map;
    } catch (e) { state.previews = {}; }
    const dates = state.index.dates || [];
    const hash = (location.hash || "").replace("#", "");
    const d = (hash && dates.includes(hash)) ? hash : (dates.includes(todayISO()) ? todayISO() : (state.index.latest || dates[0] || todayISO()));
    if (!dates.includes(d)) state.index.dates = [d, ...dates];
    await selectDate(d);
  }

  function bind() {
    els.tabs.addEventListener("click", (e) => {
      const b = e.target.closest("[data-date]");
      if (b) selectDate(b.getAttribute("data-date"));
    });
    els.prev.addEventListener("click", () => {
      const asc = [...(state.index.dates || [])].sort();
      const i = asc.indexOf(state.date);
      if (i > 0) selectDate(asc[i - 1]);
    });
    els.next.addEventListener("click", () => {
      const asc = [...(state.index.dates || [])].sort();
      const i = asc.indexOf(state.date);
      if (i >= 0 && i < asc.length - 1) selectDate(asc[i + 1]);
    });
    els.refresh.addEventListener("click", async () => {
      els.refresh.disabled = true; els.refresh.textContent = "…";
      try { await init(true); toast("Up to date"); }
      catch (e) { toast("Could not refresh"); }
      finally { els.refresh.disabled = false; els.refresh.textContent = "⟳"; }
    });
    els.app.addEventListener("click", (e) => {
      const btn = e.target.closest("#bankApply, #bankReset");
      if (!btn) return;
      if (btn.id === "bankReset") {
        saveOverride(state.date, null);
        render();
        toast("Using app bank for " + state.date);
        return;
      }
      const inp = $("#bankInput");
      const val = parseFloat(inp ? inp.value : "");
      if (!Number.isFinite(val) || val <= 0) {
        toast("Enter a bank amount above £0");
        if (inp) inp.focus();
        return;
      }
      saveOverride(state.date, val);
      render();
      toast("Bank set to " + money(val));
    });
    els.app.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target && e.target.id === "bankInput") {
        e.preventDefault();
        const b = $("#bankApply");
        if (b) b.click();
      }
    });
  }

  /* ---------- digital rain background ---------- */
  (function rain() {
    const canvas = $("#rain");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const glyphs = "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン<>+=*";
    const fontSize = 14;
    const RAIN_BLEED = 34; // canvas extends past both screen edges so the rain always fills the phone
    const RAIN_SHIFT = 12; // nudge the cascade slightly right
    let cols = 0, drops = [], w = 0, h = 0;
    function resize() {
      w = canvas.width = window.innerWidth + RAIN_BLEED * 2;
      h = canvas.height = window.innerHeight;
      cols = Math.max(1, Math.ceil(w / fontSize));
      drops = Array.from({ length: cols }, () => Math.random() * -h / fontSize);
      ctx.font = `${fontSize}px monospace`;
    }
    function drawChar(i, y, bright) {
      const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
      ctx.fillStyle = bright ? "rgba(244,255,249,1)" : (Math.random() < .25 ? "rgba(187,247,208,.98)" : "rgba(96,230,150,.94)");
      ctx.fillText(ch, i * fontSize + RAIN_SHIFT, y * fontSize);
    }
    function frame() {
      ctx.fillStyle = "rgba(1,8,4,.07)";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < cols; i++) {
        drawChar(i, drops[i], Math.random() < .12);
        if (drops[i] * fontSize > h && Math.random() > .973) drops[i] = 0;
        drops[i] += 1;
      }
    }
    let raf = null;
    function start() {
      resize();
      if (!raf) {
        let last = 0;
        const loop = (ts) => {
          raf = requestAnimationFrame(loop);
          if (ts - last < 55) return;
          last = ts;
          frame();
        };
        raf = requestAnimationFrame(loop);
      }
    }
    window.addEventListener("resize", resize);
    window.addEventListener("orientationchange", resize);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      resize();
      for (let i = 0; i < cols; i++) {
        const y = 8 + Math.floor(Math.random() * (h / fontSize));
        for (let k = 0; k < 3; k++) drawChar(i, y + k, k === 2);
      }
      return;
    }
    start();
  })();

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  bind();
  init();
})();

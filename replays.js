/* Replay Room (inside The One) — AW cards + 1TB archive replays */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const els = {
    app: $("#app"),
    tabs: $("#dateTabs"),
    prev: $("#prevDate"),
    next: $("#nextDate"),
    refresh: $("#refreshBtn"),
    datePick: $("#datePick"),
    sourceNote: $("#sourceNote"),
    toast: $("#toast"),
  };
  const state = { datesInfo: null, date: null, day: null, prevDate: null, nextDate: null };

  /* ---------- helpers ---------- */
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
  function ordinal(n) {
    n = Number(n);
    if (!n) return "";
    if (n % 100 >= 11 && n % 100 <= 13) return n + "th";
    return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  }
  function isoDate(iso) {
    const p = String(iso || "").split("-").map(Number);
    if (p.length !== 3 || p.some((x) => !x)) return null;
    return new Date(Date.UTC(p[0], p[1] - 1, p[2]));
  }
  function longDate(iso) {
    const dt = isoDate(iso);
    return dt ? dt.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : (iso || "");
  }
  function shortDate(iso) {
    const dt = isoDate(iso);
    return dt ? dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : (iso || "");
  }
  function tabSub(iso) {
    const dt = isoDate(iso);
    return dt ? dt.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) : (iso || "");
  }
  function toast(msg) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { els.toast.hidden = true; }, 2200);
  }
  async function fetchJSON(url) {
    const res = await fetch(url + (url.includes("?") ? "&" : "?") + "t=" + Date.now(), { cache: "no-store" });
    let body = null;
    try { body = await res.json(); } catch (_) {}
    if (!res.ok) {
      const err = new Error((body && body.error) || ("HTTP " + res.status));
      err.status = res.status;
      throw err;
    }
    return body;
  }

  /* ---------- date bar ---------- */
  function renderDateBar() {
    const info = state.datesInfo;
    if (!info) return;
    const avail = new Set((info.dates || []).map((x) => x.date));
    const availSorted = [...avail].sort();
    const defs = [["Tomorrow", info.tomorrow], ["Today", info.today], ["Yesterday", info.yesterday]];
    if (state.date && !defs.some(([, d]) => d === state.date)) defs.push([tabSub(state.date), state.date]);
    els.tabs.innerHTML = defs.map(([label, d]) => `
      <button type="button" class="day-tab ${d === state.date ? "on" : ""} ${avail.has(d) ? "" : "missing"}" data-date="${esc(d)}">
        <b>${esc(label)}</b><small>${esc(tabSub(d))}</small>
      </button>`).join("");
    const before = availSorted.filter((d) => d < (state.date || ""));
    const after = availSorted.filter((d) => d > (state.date || ""));
    state.prevDate = before.length ? before[before.length - 1] : null;
    state.nextDate = after.length ? after[0] : null;
    els.prev.disabled = !state.prevDate;
    els.next.disabled = !state.nextDate;
    if (els.datePick) {
      els.datePick.value = state.date || "";
      if (availSorted.length) {
        els.datePick.min = availSorted[0];
        els.datePick.max = availSorted[availSorted.length - 1];
      }
    }
  }

  function setUrlDate(d) {
    try {
      const url = new URL(location.href);
      url.searchParams.set("date", d);
      history.replaceState(null, "", url.pathname + "?" + url.searchParams.toString() + url.hash);
    } catch (_) {}
  }

  /* ---------- loading / empty states ---------- */
  function renderLoading(text) {
    els.app.innerHTML = `<div class="loading"><div class="spinner"></div><p>${esc(text || "Loading the cards…")}</p></div>`;
  }

  function renderEmpty(date, err) {
    const info = state.datesInfo || {};
    const isTomorrow = date === info.tomorrow;
    let title = "No cards here";
    let msg = `No all-weather cards available for ${longDate(date)}.`;
    if (isTomorrow) {
      title = "Tomorrow's cards aren't published yet";
      msg = "All Info pulls tomorrow's all-weather cards each evening around 21:00. Tap refresh after then — or look at today's cards in the meantime.";
    } else if (err && err.status && err.status !== 404) {
      title = "Could not load this day";
      msg = err.message || "The local server did not answer.";
    }
    const today = info.today;
    const showToday = today && today !== date && (info.dates || []).some((x) => x.date === today);
    els.sourceNote.textContent = "";
    els.app.innerHTML = `
<div class="card empty">
  <h2>${esc(title)}</h2>
  <p>${esc(msg)}</p>
  ${showToday ? `<button type="button" class="empty-btn" data-goto="${esc(today)}">Open today's cards</button>` : ""}
</div>`;
  }

  /* ---------- day rendering ---------- */
  function runnersCount(race) {
    return race.runners_count || (race.runners || []).length;
  }

  function raceChipBits(race) {
    const bits = [];
    if (race.distance) bits.push(race.distance);
    if (race.surface) bits.push(race.surface);
    if (race.class) bits.push(`Class ${race.class}`);
    if (race.going) bits.push(race.going);
    bits.push(`${runnersCount(race)} runner${runnersCount(race) === 1 ? "" : "s"}`);
    return bits;
  }

  function renderDay(day) {
    if (!day || !day.races || !day.races.length) {
      renderEmpty(state.date, null);
      return;
    }
    els.sourceNote.textContent = "Cards: " + (day.sources || []).join(" + ") + " · replays from archive";
    const meetings = day.meetings || [];
    const totalRunners = day.counts ? day.counts.runners : day.races.reduce((n, r) => n + (r.runners || []).length, 0);
    const html = `
<section class="day-head">
  <div class="day-title">${esc(day.date_long || longDate(day.date))}</div>
  <div class="chips">
    <span class="chip green"><b>${day.races.length}</b> AW races</span>
    <span class="chip"><b>${totalRunners}</b> runners</span>
    ${meetings.map((m) => `<span class="chip">${esc(m)}</span>`).join("")}
  </div>
  <div class="day-note">Tap a horse to open its panel. The <b>play triangle</b> plays its latest archived race straight away; every archived run is listed inside the panel with its comment and result.</div>
</section>
${day.races.map((race, ri) => raceCardHtml(race, ri)).join("")}`;
    els.app.innerHTML = html;
  }

  function raceCardHtml(race, ri) {
    const verdicts = [];
    if (race.top_tip) verdicts.push(`<p><b>Top tip:</b> ${esc(race.top_tip)}${race.watch_out ? ` · <b>Watch:</b> ${esc(race.watch_out)}` : ""}</p>`);
    if (race.expert_verdict) verdicts.push(`<p>${esc(race.expert_verdict)}</p>`);
    else if (race.verdict) verdicts.push(`<p>${esc(race.verdict)}</p>`);
    const runners = (race.runners || []).map((r, hi) => horseCardHtml(r, ri, hi)).join("");
    return `
<article class="race-card" data-ri="${ri}">
  <header class="race-head">
    <div class="race-top">
      <span class="race-time">${esc(race.time || "")}</span>
      <span class="race-meet">${esc(race.meeting || "")}</span>
      <span class="race-meta">${raceChipBits(race).map(esc).join(" · ")}</span>
    </div>
    <div class="race-name">${esc(race.name || "")}</div>
  </header>
  ${verdicts.length ? `<details class="race-verdict"><summary>Verdict &amp; comments</summary><div class="verdict-body">${verdicts.join("")}</div></details>` : ""}
  <div class="runners">${runners}</div>
</article>`;
  }

  function horseCardHtml(r, ri, hi) {
    const tags = summaryTags(r).slice(0, 4);
    const arch = r.archive || [];
    const isNr = r.status === "NR";
    const subBits = [];
    if (r.jockey) subBits.push(r.jockey + (r.jockey_claim ? ` (${r.jockey_claim}lb)` : ""));
    if (r.trainer) subBits.push(r.trainer);
    if (r.draw) subBits.push(`draw ${r.draw}`);
    if (r.weight) subBits.push(r.weight);
    if (r.official_rating != null) subBits.push(`OR ${r.official_rating}`);
    if (r.days != null) subBits.push(`${r.days}d`);
    const playTitle = arch.length
      ? `Play latest archived race (${arch.length} replay${arch.length === 1 ? "" : "s"})`
      : "No archived replay yet";
    return `
<article class="horse-card${isNr ? " nr" : ""}" data-ri="${ri}" data-hi="${hi}">
  <div class="horse-head">
    <span class="cloth">${esc(r.cloth ?? "–")}</span>
    <button type="button" class="horse-toggle" aria-expanded="false">
      <span class="horse-line">
        <span class="hname">${esc(r.horse || "")}</span>
        ${r.odds ? `<span class="odds">${esc(r.odds)}</span>` : ""}
        ${isNr ? `<span class="nr-tag">NR</span>` : ""}
      </span>
      <span class="hsub">${esc(subBits.join(" · "))}</span>
      ${tags.length ? `<span class="htags">${tags.map((t) => `<span class="tag ${t.cls}" title="${esc(t.title || t.label)}">${esc(t.label)}</span>`).join("")}</span>` : ""}
    </button>
    <button type="button" class="play-btn" ${arch.length ? "" : "disabled"} title="${esc(playTitle)}" aria-label="${esc(playTitle)}">
      <span class="tri" aria-hidden="true"></span>
      ${arch.length ? `<small>${arch.length}</small>` : ""}
    </button>
  </div>
  <div class="horse-body" hidden></div>
</article>`;
  }

  function summaryTags(r) {
    const out = [];
    const add = (label, cls, title) => {
      if (!out.some((t) => t.label === label)) out.push({ label, cls, title: title || label });
    };
    const factors = r.factors || [];
    const signals = r.signals || [];
    const fLabels = factors.map((f) => f.label || "");
    const sLabels = signals.map((f) => f.label || "");
    const comments = [
      r.last_run && r.last_run.comment, r.timeform_comment, r.commentary, r.atr_summary,
      r.archive && r.archive[0] && r.archive[0].comment,
    ].filter(Boolean).join(" ").toLowerCase();
    const tagsAll = ((r.archive && r.archive[0] && r.archive[0].hard_luck_tags) || "").toLowerCase();
    const hard = factors.find((f) => f.label === "Hard-luck story");
    const minor = factors.find((f) => f.label === "Minor trouble in running");
    if (hard || r.severe_trouble) add("soft run", "amber", hard && hard.detail ? `Hard-luck story: ${hard.detail}` : "Hard-luck / severe trouble in running");
    if (r.soft_ride) add("soft ride", "amber", "Soft ride flag");
    if (minor || /hampered|not much room|short of room|no room|checked|bumped|denied a run|denied clear|denied run/.test(comments) || /hampered|short_of_room|not_much_room|checked/.test(tagsAll)) {
      add("hampered", "amber", minor && minor.detail ? `Trouble in running: ${minor.detail}` : "Hampered / trouble in running");
    }
    if (/slowly|dwelt/.test(comments) || /slow_start/.test(tagsAll) || fLabels.some((x) => x.startsWith("Slow start"))) {
      add("slow start", "red", "Slow start");
    }
    if (fLabels.includes("Late headway / kept on") || /kept on|ran on well|closed late|stayed on/.test(comments)) {
      add("kept on", "green", "Kept on / late headway");
    }
    if (fLabels.includes("Weakened / one pace") || /weakened|never nearer|no extra|never involved|one pace/.test(comments)) {
      add("one pace", "red", "Weakened / one pace");
    }
    if (r.cd && r.cd.time_txt) add(`C&D ${r.cd.time_txt}`, "green", `Best exact C&D: ${r.cd.time_txt}${r.cd.date ? " · " + r.cd.date : ""} · ${r.cd.wins || 0} C&D wins`);
    const hist = r.history || {};
    if ((!r.cd || !r.cd.time_txt) && hist.course_distance_wins > 0) add(`C&D ×${hist.course_distance_wins}`, "green", "Proven C&D winner");
    if (hist.course_wins > 0 && !hist.course_distance_wins) add(`course ×${hist.course_wins}`, "green", "Course winner");
    if (hist.distance_wins > 0 && !hist.course_distance_wins) add(`trip ×${hist.distance_wins}`, "green", "Distance winner");
    const lr = r.last_run || {};
    if (lr.position === 1) add("won LTO", "green", `Won last time at ${lr.course || ""} ${lr.distance || ""}`);
    else if (lr.position === 2 || lr.position === 3) add("placed LTO", "green", `${lr.result || ordinal(lr.position)} last time at ${lr.course || ""} ${lr.distance || ""}`);
    else if (lr.position >= 8) add("poor LTO", "red", `${lr.result || ordinal(lr.position)} last time at ${lr.course || ""}`);
    if ((r.jockey_claim || 0) >= 3) add(`${r.jockey_claim}lb claimer`, "blue", "Claiming jockey");
    const wd = r.changes && r.changes.weight && r.changes.weight.delta_lbs;
    if (typeof wd === "number" && wd < 0) add(`${Math.abs(wd)}lb lighter`, "green", "Less weight than last run");
    else if (typeof wd === "number" && wd > 0 && wd >= 4) add(`${wd}lb more`, "amber", "More weight than last run");
    // ensure the soft-run / trouble flags come first
    const prio = { amber: 0, red: 1, green: 2, blue: 3 };
    out.sort((a, b) => (prio[a.cls] ?? 9) - (prio[b.cls] ?? 9));
    return out;
  }

  function combinedFactors(r) {
    const rows = [];
    const seen = new Set();
    const push = (f, src) => {
      if (!f) return;
      const label = String(f.label || "").trim();
      if (!label) return;
      const pts = Number(f.points || 0);
      const detail = String(f.detail || "").trim();
      const key = label + "|" + pts;
      if (seen.has(key)) return;
      seen.add(key);
      rows.push({ label, pts, detail, src });
    };
    for (const f of r.factors || []) push(f, "improver");
    for (const f of r.signals || []) push(f, "signal");
    rows.sort((a, b) => Math.abs(b.pts) - Math.abs(a.pts));
    return rows.slice(0, 10);
  }

  function resultLine(run) {
    const bits = [];
    if (run.finish_pos) bits.push(`${ordinal(run.finish_pos)}${run.field_size ? "/" + run.field_size : ""}`);
    else bits.push("ran");
    if (run.dist_beaten) bits.push(`beaten ${run.dist_beaten}`);
    if (run.sp) bits.push(`SP ${run.sp}`);
    if (run.or_rating != null) bits.push(`OR ${run.or_rating}`);
    return bits.join(" · ");
  }

  function replayItemHtml(run, k) {
    const place = run.finish_pos ? `${ordinal(run.finish_pos)}${run.field_size ? "/" + run.field_size : ""}` : "ran";
    const meta = [place, run.jockey || "", run.or_rating != null ? `OR ${run.or_rating}` : "", run.sp ? `SP ${run.sp}` : ""].filter(Boolean).join(" · ");
    return `
<button type="button" class="replay-item${k === 0 ? " on" : ""}" data-k="${k}">
  <span class="ri-tri"><span class="tri" aria-hidden="true"></span></span>
  <span class="ri-main">
    <b>${esc(shortDate(run.date))} · ${esc(run.meeting || "")}${run.distance ? " · " + esc(run.distance) : ""}</b>
    <small>${esc(meta)}${run.hard_luck_tags ? " · " + esc(run.hard_luck_tags.replace(/_/g, " ")) : ""}</small>
    ${run.comment ? `<span class="ri-comment">“${esc(run.comment)}”</span>` : ""}
  </span>
</button>`;
  }

  function buildBodyHtml(r) {
    const arch = r.archive || [];
    const factors = combinedFactors(r);
    const lr = r.last_run || {};
    const hist = r.history || {};
    const comments = [];
    const seenC = new Set();
    const addComment = (t) => {
      t = String(t || "").trim();
      if (!t || seenC.has(t)) return;
      seenC.add(t);
      comments.push(t);
    };
    addComment(r.commentary);
    addComment(r.timeform_comment);
    addComment(r.atr_summary);
    const factorsHtml = factors.length ? `<div class="factor-list">${factors.map((f) => {
      const sign = f.pts > 0 ? "+" : (f.pts < 0 ? "" : "");
      const cls = f.pts > 0 ? "pos" : f.pts < 0 ? "neg" : "";
      return `<div class="factor-row ${cls}"><span class="fpts">${sign}${esc(f.pts)}</span><span class="fbody"><b>${esc(f.label)}</b>${f.detail ? ` <span>— ${esc(f.detail)}</span>` : ""}</span></div>`;
    }).join("")}</div>` : "";
    const lastRunHtml = lr && lr.date ? `
<p class="lastrun-text"><b>${esc(lr.result || "")}${lr.runners ? `/${esc(lr.runners)}` : ""}</b> · ${esc(shortDate(lr.date))} · ${esc(lr.course || "")}${lr.distance ? " " + esc(lr.distance) : ""}${lr.odds ? ` · SP ${esc(lr.odds)}` : ""}${lr.weight ? ` · ${esc(lr.weight)}` : ""}${lr.bha != null ? ` · OR ${esc(lr.bha)}` : ""}${lr.beaten ? ` · beaten ${esc(lr.beaten)}` : ""}
  ${lr.comment ? `<span class="quote">“${esc(lr.comment)}”</span>` : ""}
</p>` : `<p class="lastrun-text">No last-run details on the card.</p>`;
    const cdbest = r.cd && r.cd.time_txt
      ? `${r.cd.time_txt} · ${shortDate(r.cd.date)} · ${r.cd.wins || 0} win${r.cd.wins === 1 ? "" : "s"}`
      : "No exact C&D clock";
    const hasAwHistory = !!(r.changes && Object.keys(r.changes).length) ||
      !!(hist.course_wins || hist.course_distance_wins || hist.distance_wins);
    const cdWins = hist.course_distance_wins || (r.cd && r.cd.wins) || 0;
    const record = hasAwHistory
      ? `course ${hist.course_wins || 0} · C&D ${hist.course_distance_wins || 0} · trip ${hist.distance_wins || 0}`
      : `C&D ${cdWins} (archive) · course/trip n/a before AW build`;
    const metaRows = [
      ["C&D best (archive)", cdbest],
      ["Course / C&D / trip wins", record],
      ["Headgear", (r.headgear || []).join(", ") || "None"],
      ["Form · days", `${r.form || "—"} · ${r.days != null ? r.days + "d" : "—"}`],
      ["Jockey", r.jockey ? `${r.jockey}${r.jockey_claim ? ` (${r.jockey_claim}lb claim)` : ""}` : "—"],
      ["Trainer · draw · weight", [r.trainer || "", r.draw ? `draw ${r.draw}` : "", r.weight || "", r.official_rating != null ? `OR ${r.official_rating}` : ""].filter(Boolean).join(" · ") || "—"],
    ];
    return `
<div class="replay-block">
  <div class="rp-now"><span class="rp-kicker">NOW PLAYING</span><span class="rp-title">${arch.length ? "Latest archived race — loading…" : "No archived replay"}</span></div>
  ${arch.length ? `
  <div class="video-wrap"><video class="replay-video" controls playsinline preload="metadata"></video></div>
  <div class="rp-comment"></div>
  <h4 class="section-mini">All replays in the archive (${arch.length})</h4>
  <div class="replay-list">${arch.map(replayItemHtml).join("")}</div>` : `
  <div class="no-video">No replay for this horse in the 1TB archive yet.${lr.comment ? " The last-run note from the card is below." : ""}</div>`}
</div>
<div class="details-block">
  <h4 class="section-mini">Last run — cards</h4>
  ${lastRunHtml}
  ${factorsHtml ? `<h4 class="section-mini">Why flagged — C&amp;D, soft run, hampered, changes</h4>${factorsHtml}` : ""}
  ${comments.length ? `<h4 class="section-mini">Comment</h4>${comments.map((c) => `<p class="comment-p">${esc(c)}</p>`).join("")}` : ""}
  <h4 class="section-mini">Profile</h4>
  <div class="meta-grid">${metaRows.map(([k, v]) => `<div class="meta-item"><b>${esc(k)}</b>${esc(v)}</div>`).join("")}</div>
</div>`;
  }

  /* ---------- horse panels / video ---------- */
  function horseFromCard(card) {
    if (!state.day) return null;
    const ri = Number(card.dataset.ri), hi = Number(card.dataset.hi);
    const race = state.day.races[ri];
    return race ? race.runners[hi] : null;
  }

  function pauseAllVideos(except) {
    $$("video", els.app).forEach((v) => {
      if (v !== except && !v.paused) {
        try { v.pause(); } catch (_) {}
      }
    });
  }

  function selectReplay(card, k, autoplay) {
    const r = horseFromCard(card);
    if (!r) return;
    const arch = r.archive || [];
    const run = arch[k];
    if (!run) return;
    const body = $(".horse-body", card);
    const video = $(".replay-video", body);
    if (!video) return;
    pauseAllVideos(video);
    card.dataset.replayK = String(k);
    video.src = `/api/video/${run.race_pk}`;
    video.load();
    const title = $(".rp-title", body);
    if (title) {
      title.textContent = `${shortDate(run.date)} · ${run.meeting || ""}${run.distance ? " " + run.distance : ""} · ${run.finish_pos ? ordinal(run.finish_pos) + (run.field_size ? "/" + run.field_size : "") : "ran"}`;
    }
    const cEl = $(".rp-comment", body);
    if (cEl) {
      const parts = [];
      if (run.comment) parts.push(`“${esc(run.comment)}”`);
      if (run.hard_luck_tags) parts.push(`<b>Tags:</b> ${esc(run.hard_luck_tags.replace(/_/g, " "))}`);
      cEl.innerHTML = parts.length ? parts.join("<br>") : "No comment stored for this replay.";
    }
    $$(".replay-item", body).forEach((b, i) => b.classList.toggle("on", i === k));
    if (autoplay) {
      const p = video.play();
      if (p && p.catch) p.catch(() => {});
    }
  }

  function openHorse(card, autoplay) {
    const r = horseFromCard(card);
    if (!r) return;
    const body = $(".horse-body", card);
    if (!body.dataset.built) {
      body.innerHTML = buildBodyHtml(r);
      body.dataset.built = "1";
    }
    body.hidden = false;
    card.classList.add("open");
    const tog = $(".horse-toggle", card);
    if (tog) tog.setAttribute("aria-expanded", "true");
    const arch = r.archive || [];
    if (arch.length) {
      const video = $(".replay-video", body);
      if (video && !video.dataset.loaded) {
        selectReplay(card, 0, autoplay);
        video.dataset.loaded = "1";
      } else if (autoplay && video) {
        pauseAllVideos(video);
        const p = video.play();
        if (p && p.catch) p.catch(() => {});
      }
    }
  }

  function closeHorse(card) {
    const body = $(".horse-body", card);
    if (body) {
      body.hidden = true;
      const video = $(".replay-video", body);
      if (video && !video.paused) {
        try { video.pause(); } catch (_) {}
      }
    }
    card.classList.remove("open");
    const tog = $(".horse-toggle", card);
    if (tog) tog.setAttribute("aria-expanded", "false");
  }

  function toggleHorse(card) {
    if (card.classList.contains("open")) closeHorse(card);
    else openHorse(card, false);
  }

  /* ---------- load day ---------- */
  async function loadDay(d, opts = {}) {
    state.date = d;
    setUrlDate(d);
    pauseAllVideos(null);
    renderDateBar();
    if (!opts.quiet) renderLoading(`Loading ${longDate(d)} cards…`);
    els.sourceNote.textContent = "";
    try {
      const day = await fetchJSON(`/api/day/${d}`);
      state.day = day;
      renderDay(day);
    } catch (err) {
      state.day = null;
      renderEmpty(d, err);
    }
  }

  async function init(quiet) {
    if (!quiet) renderLoading("Loading the cards…");
    try {
      const info = await fetchJSON("/api/dates");
      state.datesInfo = info;
      const wanted = new URLSearchParams(location.search).get("date");
      let d = wanted && /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : (info.default || info.today);
      if (!d) d = info.today;
      state.date = d;
      renderDateBar();
      await loadDay(d, { quiet: true });
    } catch (err) {
      els.sourceNote.textContent = "";
      els.app.innerHTML = `<div class="card empty"><h2>Replays need the home PC</h2><p>This page can’t reach the local archive server from here. On your home Wi-Fi open <b>http://192.168.0.114:8787/</b> (or <b>http://192.168.0.107:8787/</b>) — Replay Room is built into The One there, with today’s and tomorrow’s cards and the 1TB replays.</p></div>`;
    }
  }

  function bind() {
    els.tabs.addEventListener("click", (e) => {
      const b = e.target.closest("[data-date]");
      if (b) loadDay(b.getAttribute("data-date"));
    });
    els.prev.addEventListener("click", () => { if (state.prevDate) loadDay(state.prevDate); });
    els.next.addEventListener("click", () => { if (state.nextDate) loadDay(state.nextDate); });
    els.refresh.addEventListener("click", async () => {
      els.refresh.disabled = true;
      try { await init(true); toast("Refreshed"); }
      catch (_) { toast("Could not refresh"); }
      finally { els.refresh.disabled = false; }
    });
    els.datePick.addEventListener("change", () => {
      const v = els.datePick.value;
      if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) loadDay(v);
    });
    els.app.addEventListener("click", (e) => {
      const emptyBtn = e.target.closest("[data-goto]");
      if (emptyBtn) { loadDay(emptyBtn.getAttribute("data-goto")); return; }
      const replayBtn = e.target.closest(".replay-item");
      if (replayBtn) {
        const card = replayBtn.closest(".horse-card");
        const k = Number(replayBtn.dataset.k || 0);
        if (card) selectReplay(card, k, true);
        return;
      }
      const playBtn = e.target.closest(".play-btn");
      if (playBtn) {
        const card = playBtn.closest(".horse-card");
        if (card && !playBtn.disabled) openHorse(card, true);
        return;
      }
      const toggle = e.target.closest(".horse-toggle");
      if (toggle) {
        const card = toggle.closest(".horse-card");
        if (card) toggleHorse(card);
      }
    });
    // only one replay plays at a time
    els.app.addEventListener("play", (e) => {
      if (e.target && e.target.matches && e.target.matches("video")) pauseAllVideos(e.target);
    }, true);
    els.app.addEventListener("error", (e) => {
      if (e.target && e.target.matches && e.target.matches("video")) {
        toast("Could not load that replay from the archive");
      }
    }, true);
  }

  /* ---------- digital rain background ---------- */
  (function rain() {
    const canvas = $("#rain");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const glyphs = "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン<>+=*";
    const fontSize = 14;
    const RAIN_BLEED = 34;
    const RAIN_SHIFT = 12;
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
      if (raf) return;
      let last = 0;
      const loop = (ts) => {
        raf = requestAnimationFrame(loop);
        if (ts - last < 55) return;
        last = ts;
        frame();
      };
      raf = requestAnimationFrame(loop);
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

  bind();
  init();
})();

/* The One — animated race preview
   Horse silhouettes: CC0 public domain (OpenClipart via FreeSVG.org);
   two-frame gallop sprite generated into icons/horse-sprite.png. */
(() => {
  "use strict";

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const root = $("#previewRoot");
  const state = { data: null };
  let simPlayed = false;
  let simRaf = 0;

  /* ---------- helpers ---------- */
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
  const ord = (n) => {
    n = Number(n);
    if (!n) return "";
    if (n % 100 >= 11 && n % 100 <= 13) return n + "th";
    return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
  };
  const num = (v, d = 2) => Number(v).toFixed(d);
  const fmtScore = (v) => (Number(v) < 0 ? "−" : "") + Math.abs(Number(v)).toFixed(1);
  const signedLb = (v) => (Number(v) > 0 ? "+" : "") + Number(v) + "lb";
  const fmtDate = (iso) => {
    if (!iso) return "";
    const p = String(iso).split("-").map(Number);
    if (p.length !== 3) return iso;
    const dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    return dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  };
  const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function todayISO() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  async function fetchJSON(path) {
    const res = await fetch(path + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  function ppHtml(p) {
    if (!p.pp || !p.pp.length) return "";
    const pills = p.pp.map((m, i) => `<span class="pp-pill">${ord(i + 1)} <b>£${(Number(m) * 0.10).toFixed(2)}</b></span>`).join("");
    return `
<div class="pp-captured">
  <h5>Bet365 Position Payout · 10p stake</h5>
  <div class="pp-grid">${pills}</div>
  <div class="pp-note">10p stake total return per finishing position (stake included). ${esc(p.pp_source || "")}</div>
</div>`;
  }

  function clockChip(r) {
    if (r.clock.exact) {
      return `<span class="chip good">C&amp;D ${esc(r.clock.time_txt)} · ${esc(fmtDate(r.clock.date))}</span>`;
    }
    return `<span class="chip">No exact C&amp;D clock</span>`;
  }

  function ltoChip(r) {
    const lr = r.last_run || {};
    const pos = Number(lr.position) || 0;
    const cls = pos === 1 ? "good" : pos === 2 || pos === 3 ? "good" : pos >= 8 ? "bad" : "";
    return `<span class="chip ${cls}">LTO ${esc(lr.result || "—")}/${esc(lr.runners || "?")} · ${esc(lr.days_ago ?? r.days)}d</span>`;
  }

  function jockeyChip(r) {
    const cls = r.jockey_status === "retained" || r.jockey_status === "back" ? "good" : r.jockey_status === "booked" ? "" : "warn";
    const lbl = r.jockey_status === "retained" ? "retained" : r.jockey_status === "back" ? "back on" : r.jockey_status === "booked" ? "booked" : "new rider";
    const cl = r.jockey_claim ? ` (${r.jockey_claim}lb)` : "";
    return `<span class="chip ${cls}">${esc(r.jockey)}${cl} · ${lbl}</span>`;
  }

  /* ---------- hero / podium / stats ---------- */
  function heroHtml(d) {
    const race = d.race;
    const top = d.runners[0];
    const oc = d.verdict.one_clock_pick;
    const clockExact = d.clock_board[0];
    return `
<section class="race-hero reveal in">
  <div class="hero-top">
    <span class="kicker">THE ONE · RACE PREVIEW</span>
    <span class="hero-date">${esc(race.date_long)}</span>
  </div>
  <div class="hero-race">
    <div class="hero-time">${esc(race.time)}</div>
    <div>
      <h2 class="hero-meet">${esc(race.meeting)}</h2>
      <div class="hero-name">${esc(race.name)}</div>
    </div>
  </div>
  <div class="chips hero-chips">
    <span class="chip">Class ${esc(race.class)}</span>
    <span class="chip">${esc(race.distance)}</span>
    <span class="chip">${esc(race.surface)}</span>
    <span class="chip">${esc(race.going)}</span>
    <span class="chip">${esc(race.runners)} runners</span>
    <span class="chip">${esc(race.age)}</span>
  </div>
  <div class="hero-verdict">
    <div class="verdict-kicker">THE ONE PICK</div>
    <div class="verdict-row">
      <b>${esc(top.horse)}</b>
      <span class="odds">${esc(top.odds)}</span>
      <span class="verdict-tag">${num(top.model.index, 0)} rating · ${num(top.model.win_pct, 1)}% win chance</span>
    </div>
    <p>${esc(d.verdict.line)}</p>
  </div>
  ${oc ? `
  <div class="hero-one">
    <div><span class="one-badge">THE CLOCK</span>Fastest exact C&amp;D: <b>${esc(oc.horse)}</b> — <code>${esc(oc.time_txt)}</code> <span class="muted">(${esc(fmtDate(oc.date))}, ${esc(oc.odds)})</span></div>
    <div class="hero-one-sub">${top.horse === oc.horse ? "The clock leader is also the model's #1 — The One pick." : `The One pick is the model's #1; the clock leader is rated #${esc(oc.model_pos)} overall.`} ${clockExact ? `Field has ${d.clock_board.length} runners with an exact C&amp;D clock.` : ""}</div>
  </div>` : `
  <div class="hero-one">
    <div><span class="one-badge">THE CLOCK</span>No exact C&amp;D clock in this race</div>
    <div class="hero-one-sub">The One pick comes from the model's form, weight, jockey and market read.</div>
  </div>`}
</section>`;
  }

  function podiumHtml(d) {
    const top = d.runners.slice(0, 3);
    const topWin = Math.max(...d.runners.map((r) => r.model.win_pct || 0));
    return `
<section class="podium" aria-label="Model top three">
  ${top.map((r) => {
    const i = r.model.pos;
    const keys = [];
    if (r.clock.exact) keys.push(`C&amp;D ${esc(r.clock.time_txt)}`);
    else keys.push(`LTO ${esc(r.last_run.result)}/${esc(r.last_run.runners)}`);
    if (r.jockey_claim) keys.push(`${r.jockey_claim}lb claim`);
    keys.push(`OR ${esc(r.official_rating)}`);
    const w = Math.max(4, Math.round((r.model.win_pct / topWin) * 100));
    return `
  <article class="p-card p${i} reveal">
    <div class="p-top">
      <span class="p-rank">${i}</span>
      <span class="p-name">${esc(r.horse)}</span>
      <span class="p-odds">${esc(r.odds)}</span>
    </div>
    <div class="p-line">${esc(r.writeup)}</div>
    <div class="p-bar-row">
      <div class="p-bar"><span style="--w:${w}%"></span></div>
      <span class="p-pct">${num(r.model.win_pct, 1)}% win</span>
    </div>
    <div class="p-key">${keys.map((k) => `<span>${k}</span>`).join("")}</div>
    ${i === 1 ? `<div class="p-why">${esc(r.jockey)} · draw ${esc(r.draw)} · ${esc(r.trainer)}</div>` : ""}
  </article>`;
  }).join("")}
</section>`;
  }

  function statsHtml(d) {
    const s = d.sources;
    return `
<section class="stat-grid reveal" aria-label="Archive coverage">
  <div class="stat"><b>${s.exact_cd_runners}/${d.race.runners}</b><span>exact C&amp;D clocks</span></div>
  <div class="stat"><b>${s.last_runs_on_video}/${d.race.runners}</b><span>last runs in video archive</span></div>
  <div class="stat"><b>${s.archive_races}</b><span>replays in archive DB</span></div>
</section>`;
  }

  /* ---------- clock board ---------- */
  function clockHtml(d) {
    const rows = d.clock_board || [];
    const minT = Math.min(...rows.map((r) => r.time_sec));
    const maxRange = Math.max(0.001, Math.max(...rows.map((r) => r.time_sec)) - minT);
    const barWidth = (t) => {
      const rel = (t - minT) / maxRange;
      return Math.max(34, Math.round(100 - rel * 58));
    };
    return `
<section class="pcard reveal" aria-label="Exact course and distance clock">
  <div class="section-head">
    <div><div class="kicker">THE CLOCK</div><h3>Fastest exact C&amp;D times</h3></div>
    <div class="section-sub">${esc(d.race.meeting)} · ${esc(d.race.surface)} · ${esc(d.race.distance)} (${d.race.distance_yards} yds)</div>
  </div>
  ${rows.map((r, i) => `
  <div class="clock-row" style="--d:${i * 120}ms">
    <span class="clock-pos">${i + 1}</span>
    <div class="clock-main">
      <div class="clock-top">
        <b>${esc(r.horse)}</b>
        <span class="c-odds">${esc(r.odds)}${r.wins ? ` · ${r.wins} C&amp;D win${r.wins === 1 ? "" : "s"}` : ""}</span>
        <span class="clock-time mono">${esc(r.time_txt)}</span>
      </div>
      <div class="clock-bar"><span style="--bar:${barWidth(r.time_sec)}%"></span></div>
      <div class="clock-meta">Set ${esc(fmtDate(r.date))}${r.gap_s > 0 ? ` · <span class="clock-gap">+${r.gap_s.toFixed(2)}s</span> off the fastest` : " · fastest exact C&D clock"}</div>
    </div>
  </div>`).join("")}
  <details>
    <summary>${d.no_clock.length} runners without an exact C&amp;D clock</summary>
    <div class="details-body">
      <ul class="nt-list">
        ${d.no_clock.map((x) => `<li><span><b>${esc(x.horse)}</b> · ${esc(x.odds)}<br>${esc(x.note)}</span></li>`).join("")}
      </ul>
    </div>
  </details>
  <details>
    <summary>Recent ${esc(d.race.meeting)} ${esc(d.race.distance)} winners in the archive (${d.recent_cd_races.length})</summary>
    <div class="details-body">
      <ul class="recent-list">
        ${d.recent_cd_races.map((r) => `
        <li><b>${esc(fmtDate(r.date))} ${esc(r.time)}</b> — ${esc(r.winner)} <em>${esc(r.winning_time)}</em>
          <span class="comm">${esc((r.comment || "").slice(0, 150))}${(r.comment || "").length > 150 ? "…" : ""}</span></li>`).join("")}
      </ul>
    </div>
  </details>
  <p class="fine">${esc(d.race.track_note)}${d.race.clock_footnote ? " " + esc(d.race.clock_footnote) : ""}</p>
</section>`;
  }

  /* ---------- simulated model race ---------- */
  function simHtml(d) {
    // Lanes are listed in cloth-number order; data-idx keeps each runner's predicted finish index.
    const lanes = d.runners.map((r, i) => ({ r, i, cloth: Number(r.cloth) || i + 1 }))
      .sort((a, b) => a.cloth - b.cloth || a.i - b.i);
    return `
<section class="pcard sim-card reveal" id="simCard" aria-label="Simulated model race">
  <div class="section-head">
    <div><div class="kicker">MODEL RACE</div><h3>How the model sees it unfolding</h3></div>
    <button class="sim-btn" id="simReplay" type="button">▶ Replay</button>
  </div>
  <div class="sim-stage">
    <span id="simStage"><b>READY</b> · simulated from ratings</span>
    <span class="mono" id="simPct">0%</span>
  </div>
  <div class="sim-lanes" id="simLanes">
    ${lanes.map(({ r, i, cloth }) => `
    <div class="lane" data-pos="${i + 1}" data-idx="${i}" data-cloth="${cloth}">
      <span class="lane-pos" title="Cloth #${cloth}">${cloth}</span>
      <span class="lane-name">${esc(r.horse)} <i>${esc(r.odds)}</i></span>
      <div class="lane-track">
        <div class="lane-fill"></div>
        <b class="horse-place" aria-hidden="true"></b>
        <span class="lane-runner" title="${esc(r.horse)} — #${cloth}"><span class="horse-bob"><span class="horse-frames"><i class="hf hf-a"></i><i class="hf hf-b"></i></span><b class="horse-no">${cloth}</b></span></span>
      </div>
    </div>`).join("")}
  </div>
  <div class="sim-foot"><b>Not real footage.</b> Lanes are listed by cloth number; as each horse crosses the line, its finishing place (1st, 2nd, 3rd…) appears at the left of its lane.</div>
</section>`;
  }

  function finishOrderText(d, n = 3) {
    return d.runners.slice(0, n).map((r, i) => `${ord(i + 1)} #${r.cloth || i + 1} ${r.horse}`).join(" · ");
  }

  function setupSim(d) {
    const card = $("#simCard");
    if (!card) return;
    const btn = $("#simReplay");
    const stage = $("#simStage");
    const pct = $("#simPct");
    const lanes = $$(".lane", card);
    if (!lanes.length) return;
    const topRaw = Math.max(...d.runners.map((r) => r.model.raw));
    const minRaw = Math.min(...d.runners.map((r) => r.model.raw));
    const spread = Math.max(1e-6, topRaw - minRaw);
    // Staggered speeds: predicted 1st crosses first, then 2nd, 3rd, ... Last finisher ends the race.
    const durs = d.runners.map((r, i) => {
      const q = (topRaw - r.model.raw) / spread;
      return 4.2 + i * 0.16 + 2.6 * Math.max(0, Math.min(1, q));
    });
    const maxDur = Math.max(...durs);
    const stageFor = (p) => {
      if (p <= 0.02) return "AWAY";
      if (p < 0.34) return "3F OUT";
      if (p < 0.60) return "2F OUT";
      if (p < 0.84) return "1F OUT";
      if (p < 1) return "FINAL FURLONG";
      return "FINISH";
    };
    const setStage = (p, done) => {
      const s = done ? "FINISH" : stageFor(p);
      stage.innerHTML = `<b>${s}</b> · ${done ? esc(finishOrderText(d, 3)) : "simulated from ratings"}`;
      pct.textContent = Math.round(Math.min(1, p) * 100) + "%";
    };

    const markFinished = (lane) => {
      lane.classList.add("done");
      const idx = Number(lane.dataset.idx) || 0;
      const place = $(".horse-place", lane);
      if (place) place.textContent = ord(idx + 1);
    };

    const reset = () => {
      cancelAnimationFrame(simRaf);
      card.classList.remove("finished", "running");
      lanes.forEach((lane) => {
        lane.classList.remove("done");
        const runner = $(".lane-runner", lane);
        const fill = $(".lane-fill", lane);
        const place = $(".horse-place", lane);
        if (runner) runner.style.transform = "translate3d(0,0,0)";
        if (fill) fill.style.width = "0%";
        if (place) place.textContent = "";
      });
      setStage(0, false);
    };

    const finishStatic = () => {
      lanes.forEach((lane) => {
        const runner = $(".lane-runner", lane);
        const fill = $(".lane-fill", lane);
        const track = $(".lane-track", lane);
        if (!runner || !track) return;
        const x = Math.max(0, track.clientWidth - runner.offsetWidth - 2);
        runner.style.transform = `translate3d(${x}px,0,0)`;
        if (fill) fill.style.width = "100%";
        markFinished(lane);
      });
      card.classList.remove("running");
      card.classList.add("finished");
      setStage(1, true);
      if (btn) btn.disabled = false;
      btn.textContent = "▶ Replay";
    };

    const play = () => {
      cancelAnimationFrame(simRaf);
      if (reducedMotion()) { finishStatic(); return; }
      reset();
      card.classList.add("running");
      if (btn) { btn.disabled = true; btn.textContent = "Racing…"; }
      // let layout settle before measuring
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const maxX = lanes.map((lane) => {
            const track = $(".lane-track", lane);
            const runner = $(".lane-runner", lane);
            return Math.max(0, track.clientWidth - runner.offsetWidth - 2);
          });
          const t0 = performance.now();
          const tick = (now) => {
            const t = (now - t0) / 1000;
            let leadP = 0;
            let home = 0;
            lanes.forEach((lane, i) => {
              const idx = Number(lane.dataset.idx) || 0;
              const u = Math.min(1, t / durs[idx]);
              const p = u * u * (3 - 2 * u); // smooth ease-in-out
              const x = p * maxX[i];
              const runner = $(".lane-runner", lane);
              const fill = $(".lane-fill", lane);
              if (runner) runner.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
              if (fill) fill.style.width = (p * 100).toFixed(1) + "%";
              if (idx === 0) leadP = p;
              if (u >= 1) {
                if (!lane.classList.contains("done")) markFinished(lane);
                home += 1;
              }
            });
            if (t < maxDur) {
              if (leadP >= 1) {
                stage.innerHTML = `<b>FINISH</b> · ${home}/${lanes.length} home`;
              } else {
                setStage(leadP, false);
              }
              pct.textContent = Math.min(100, Math.round((t / maxDur) * 100)) + "%";
              simRaf = requestAnimationFrame(tick);
            } else {
              lanes.forEach((lane) => { if (!lane.classList.contains("done")) markFinished(lane); });
              card.classList.remove("running");
              card.classList.add("finished");
              setStage(1, true);
              if (btn) { btn.disabled = false; btn.textContent = "▶ Replay"; }
            }
          };
          simRaf = requestAnimationFrame(tick);
        });
      });
    };

    if (btn) {
      btn.addEventListener("click", () => { simPlayed = true; play(); });
    }
    if (reducedMotion()) {
      finishStatic();
      return;
    }
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((en) => {
          if (en.isIntersecting && !simPlayed) {
            simPlayed = true;
            play();
            io.disconnect();
          }
        });
      }, { threshold: 0.3 });
      io.observe(card);
    } else {
      simPlayed = true;
      play();
    }
  }

  /* ---------- runner cards ---------- */
  function partsHtml(r) {
    return r.model.parts.map((p) => {
      const pct = p.score > 0 ? Math.max(0, Math.min(100, (p.score / p.max) * 100)) : 0;
      return `
    <div class="mp-row">
      <span class="mp-label">${esc(p.label)}</span>
      <div class="mp-bar"><span class="${p.score < 0 ? "neg" : ""}" style="width:${pct.toFixed(1)}%"></span></div>
      <span class="mp-val ${p.score < 0 ? "neg" : ""}">${fmtScore(p.score)}/${p.max}</span>
    </div>`;
    }).join("");
  }

  function runnerHtml(r, maxWin, i, onePickHorse) {
    const pos = r.model.pos;
    const cls = pos === 1 ? " rc-top1" : pos === 2 ? " rc-top2" : pos === 3 ? " rc-top3" : "";
    const w = Math.max(3, Math.round((r.model.win_pct / maxWin) * 100));
    const lr = r.last_run || {};
    const flags = [];
    if (pos === 1) flags.push(`<span class="chip flag">THE ONE PICK</span>`);
    if (onePickHorse && r.horse === onePickHorse) flags.push(`<span class="chip flag-one">FASTEST C&amp;D</span>`);
    const wtDelta = r.changes.weight_delta;
    const markDelta = r.changes.mark_delta;
    const headgear = (r.headgear || []).join(" + ");
    const factors = (r.aw_factors || []).slice(0, 4).map((f) => `${f.label} (${f.points > 0 ? "+" : ""}${f.points})`).join(" · ");
    return `
<article class="runner-card${cls} reveal" style="--sd:${(i % 4) * 55}ms">
  <div class="rc-head">
    <span class="rc-rank">${pos}</span>
    <div class="rc-title">
      <div class="rc-horse">
        <span>${esc(r.horse)}</span>
        <span class="rc-cloth">#${esc(r.cloth)}</span>
        <span class="rc-odds">${esc(r.odds)}</span>
      </div>
      <div class="rc-sub">${esc(r.age)}yo · draw ${esc(r.draw)} · ${esc(r.trainer)} / ${esc(r.jockey)}${r.jockey_claim ? ` (${r.jockey_claim}lb claim)` : ""}</div>
    </div>
    <div class="rc-score"><b>${num(r.model.index, 0)}</b><small>model rating</small></div>
  </div>
  <div class="rc-probs">
    <span>Win chance <b>${num(r.model.win_pct, 1)}%</b></span>
    <span>Model score <b>${num(r.model.raw, 1)}/100</b></span>
    <span>${esc(r.result_label)}</span>
  </div>
  <div class="wbar"><span style="--w:${w}%"></span></div>
  <div class="rc-chips">
    ${flags.join("")}
    ${clockChip(r)}
    ${ltoChip(r)}
    ${jockeyChip(r)}
    <span class="chip ${wtDelta < 0 ? "good" : wtDelta > 0 ? "warn" : ""}">${esc(r.weight)}${wtDelta ? ` · ${signedLb(wtDelta)} vs LTO` : " · same weight"}</span>
    <span class="chip">OR ${esc(r.official_rating)}${markDelta ? ` (${markDelta > 0 ? "+" : ""}${markDelta})` : " · same mark"}</span>
    ${headgear ? `<span class="chip">${esc(headgear)}</span>` : ""}
    <span class="chip ${r.aw_score > 0 ? "good" : r.aw_score < 0 ? "bad" : ""}">AW ${r.aw_score > 0 ? "+" : ""}${esc(r.aw_score)} · ${esc(r.grade_label)}</span>
  </div>
  <p class="rc-writeup">${esc(r.writeup)}</p>
  <div class="rc-reasons">
    <div class="rcol">
      <h4>Why it can win</h4>
      <ul>${(r.why || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    </div>
    <div class="rcol against">
      <h4>Why it might not</h4>
      <ul>${(r.against || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    </div>
  </div>
  <div class="rc-lastrun">
    <div class="lr-head">Last run · <b>${esc(fmtDate(lr.date))}</b> · ${esc(lr.course)} ${esc(lr.distance)} (${esc(lr.going)}) · ${esc(lr.result)}/${esc(lr.runners)} · SP ${esc(lr.odds)}${lr.has_video ? " · replay in archive" : ""}</div>
    <p>“${esc(lr.comment)}”</p>
  </div>
  ${ppHtml(r)}
  <details class="rc-details">
    <summary>AW view, tote details &amp; model breakdown</summary>
    <div class="details-body">
      <div class="detail-block">
        <h5>AW Improvers view — ${esc(r.grade_label)} (${r.aw_score > 0 ? "+" : ""}${esc(r.aw_score)})</h5>
        <p>${esc(r.aw_commentary)}</p>
        ${factors ? `<p class="fine">Factors: ${esc(factors)}</p>` : ""}
      </div>
      <div class="detail-block">
        <h5>C&amp;D evidence</h5>
        <p>${esc(r.clock.note)}</p>
      </div>
      <div class="detail-block">
        <h5>Jockey &amp; last-run detail</h5>
        <p>${esc(r.jockey_note || "")}${r.jockey_note ? "<br>" : ""}Last run jockey: ${esc(lr.jockey || "n/a")}${lr.jockey && lr.jockey === r.jockey ? " (same rider again today)" : ""} · weight ${esc(lr.weight)} · OR ${esc(lr.bha)} · TF ${esc(r.timeform_stars)}★${headgear ? ` · headgear: ${esc(headgear)}` : ""}</p>
      </div>
      <div class="detail-block">
        <h5>Model breakdown — ${num(r.model.raw, 2)} / 100</h5>
        <div class="model-parts">${partsHtml(r)}</div>
        <p class="fine">${esc(r.model.detail.form_note || "")}</p>
      </div>
    </div>
  </details>
</article>`;
  }

  function runnersHtml(d) {
    const maxWin = Math.max(...d.runners.map((r) => r.model.win_pct || 0));
    const onePickHorse = d.verdict && d.verdict.one_clock_pick ? d.verdict.one_clock_pick.horse : "";
    return `
<section class="runner-section" aria-label="Runner by runner">
  <div class="section-head reveal">
    <div><div class="kicker">RUNNER BY RUNNER</div><h3>Predicted order &amp; the evidence</h3></div>
    <div class="section-sub">${d.runners.length} runners · model order</div>
  </div>
  ${d.runners.map((r, i) => runnerHtml(r, maxWin, i, onePickHorse)).join("")}
</section>`;
  }

  /* ---------- reveal on scroll ---------- */
  function setupReveal() {
    const els = $$(".reveal").filter((el) => !el.classList.contains("in"));
    if (!("IntersectionObserver" in window) || reducedMotion()) {
      els.forEach((el) => el.classList.add("in"));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add("in");
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.1, rootMargin: "0px 0px -24px 0px" });
    els.forEach((el) => io.observe(el));
  }

  function render(d) {
    state.data = d;
    root.innerHTML = `
${heroHtml(d)}
${podiumHtml(d)}
${statsHtml(d)}
${clockHtml(d)}
${simHtml(d)}
${runnersHtml(d)}
<section class="pcard reveal" aria-label="Method">
  <div class="section-head">
    <div><div class="kicker">HOW IT WORKS</div><h3>Transparent pre-race model</h3></div>
  </div>
  <p class="fine" style="font-size:.65rem;color:var(--dim)"><b>The One pick</b> is the model's top-rated runner in the race; the clock board and fastest exact C&amp;D are shown for context. Six parts, 100 points: <b>C&amp;D clock (25)</b> exact course/surface/distance time, discounting old clocks, plus C&amp;D wins — ${d.race.runners - d.sources.exact_cd_runners} of ${d.race.runners} runners have no exact C&amp;D clock and are scored only on proven track/trip form. <b>Last run &amp; form (25)</b> result, comment/excuse, recency, last-three form (last-place runs penalised). <b>Mark / weight / claimer (15)</b> from a neutral 6. <b>Jockey / draw / trip (10)</b> retained, returning or new rider, draw, trip change, first-time headgear. <b>Market (15)</b> odds rank. <b>AW Improvers (10)</b> composite score. Win chances are a softmax illustration, not a betting tissue.</p>
  <p class="fine">Archive used: ${d.sources.archive_races} replay races · ${d.sources.archive_runners} runner records · ${d.sources.archive_times} horse-time rows in racing.sqlite (1TB All Info drive). ${d.sources.last_runs_on_video}/${d.race.runners} of today's runners' last runs have a replay in the archive; comments, in-running notes and times are read from that database. Generated ${esc(d.generated_at)}.</p>
</section>`;
    setupReveal();
    setupSim(d);
  }

  function renderSwitch(list, current) {
    const sw = $("#raceSwitch");
    if (!sw) return;
    const dayList = list
      .filter((p) => p.date === current.date)
      .sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")) || String(a.meeting || "").localeCompare(String(b.meeting || "")));
    if (!dayList.length) { sw.style.display = "none"; return; }
    sw.innerHTML = dayList.map((p) =>
      `<a class="race-tab ${p.id === current.id ? "on" : ""}" href="?r=${encodeURIComponent(p.id)}"${p.id === current.id ? ' aria-current="page"' : ""}><b>${esc(p.time)}</b><small>${esc(p.meeting)}</small></a>`
    ).join("");
  }

  async function init() {
    try {
      const idx = await fetchJSON("data/previews/index.json");
      const wanted = new URLSearchParams(location.search).get("r");
      const list = idx.previews || [];
      let entry = wanted ? list.find((p) => p.id === wanted) : null;
      if (!entry) {
        const latestDate = list.reduce((m, p) => (p.date > m ? p.date : m), "");
        const today = todayISO();
        const pool = list.filter((p) => p.date === today);
        const fallback = list.filter((p) => p.date === latestDate);
        const sorted = (pool.length ? pool : fallback)
          .slice()
          .sort((a, b) => String(a.time || "").localeCompare(String(b.time || "")) || String(a.meeting || "").localeCompare(String(b.meeting || "")));
        entry = sorted[0] || list[0];
      }
      if (!entry) throw new Error("No previews published yet");
      renderSwitch(list, entry);
      const d = await fetchJSON(entry.file);
      render(d);
    } catch (e) {
      root.innerHTML = `<div class="pcard preview-error"><b>Preview unavailable</b><br>${esc(e.message || e)}</div>`;
    }
  }

  /* ---------- digital rain background (same theme as The One) ---------- */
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

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  init();
})();

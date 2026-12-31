# The One

**All-weather handicaps only. Fastest exact C&D horse.**

Live app: https://jobsaboba.github.io/the-one/ · Repo: https://github.com/jobsaboba/the-one

## Rule

For each UK/Ireland all-weather handicap (Wolverhampton, Kempton, Lingfield,
Southwell, Chelmsford City, Newcastle, Dundalk):

1. Look up every declared runner's best recorded time at the **exact same
   course, surface and distance in yards** (`racing.sqlite` → `horse_times`).
2. Shortest time = fastest. Tie → shortest betting price.
3. Fastest time wins the race — **no top-5 / price filter**.
4. Races with no runner holding an exact C&D time are skipped. One pick per
   race with a fastest time.

## Money

- **1% of the day's opening bank per pick** (editable bank box in the app,
  saved per device per date).
- Returns use **Bet365 Position Payout**: captured actual PP multipliers from
  `racing-scripts/pp_actual/<date>.json` when supplied, otherwise the house
  80% PP proxy. Potential PP returns show on each pending card.
- Published rolling bank starts at £10.00 on 31 Dec 2026.

## Data + automation

- Builder: `~/racing-scripts/the_one.py` (reads AW Improvers cards +
  `racing.sqlite` `horse_times`; writes `data/<date>.json`, `index.json`,
  `season.json`; commits & pushes).
- Morning: `~/.local/bin/the-one-morning.sh` at 07:25 (after AW Improvers).
- Results: called from `results-refresh.sh` every 30 min after AW Improvers.
- PP screenshots: drop in `~/Desktop/pp for ace/<date>/`; parsed into
  `pp_actual/<date>.json`, then run `python3 ~/racing-scripts/the_one.py --rebuild-selection --publish`
  (once results are in, rebuild only updates results — it doesn't re-pick).

## Files

- `index.html`, `styles.css`, `app.js` — PWA with digital-rain background and
  dark green panels.
- `data/` — published day files, `index.json`, `season.json`.
- `sw.js`, `manifest.webmanifest`, `icons/`.

## Race previews

`preview.html` — animated pre-race previews for every race in The One app
(31 Dec 2026: Lingfield 11:10, 12:15, 12:50, 14:35 and 15:40), with a race
switcher at the top. Each preview has an exact C&D clock board, simulated
model race, runner-by-runner cards with write-ups, last-run comments,
jockey/claimer notes, captured Bet365 PP and model breakdown.

Built by `~/racing-scripts/the_one_preview.py` (+ `the_one_preview_notes.py`
for the hand-written 31 Dec 2026 notes) into `data/previews/`. The One's pick
cards link to their race preview.

Daily automation: `the-one-morning.sh` (07:25, after AW Improvers) runs
`the_one_preview.py --publish` after `the_one.py --publish`. Every day it builds
a preview for every race in The One from the AW cards + 1TB archive database,
with automatic write-ups, C&D evidence, jockey notes and model breakdown, then
commits and pushes. The 31 Dec 2026 previews keep their curated notes; all
later days use the automatic generator. The index keeps the latest 60 days.

The bankroll is independent of previews: The One's rolling bank started at
£10.00 on 31 Dec 2026 and carries forward each day (opening = previous close,
1% per pick, Bet365 PP actual when captured).

## Replay Room (cards + 1TB archive replays)

The One now has three tabs: **Picks** (`index.html`), **Replay Room**
(`replay.html`) and **Previews** (`preview.html`).

Replay Room shows every all-weather card for tomorrow/today/yesterday (or any
available date), each runner with its soft-run / hampered / slow-start / C&D
tags, and a play triangle that streams the horse's archived races from the 1TB
drive with all runs listed per horse.

Because the videos live on the local drive, Replay Room's API + video streaming
are served by the home PC (`~/projects/aw-replays/server.py`, port 8787):

- On the phone at home: **http://192.168.0.114:8787/** or **http://192.168.0.107:8787/**
  (this serves The One itself — all three tabs — with the replay API beside it)
- On GitHub Pages the tabs still work, but Replay Room shows a "needs the home
  PC" notice since the public site cannot reach the local 1TB archive.

Local server files: `~/projects/aw-replays/` (`server.py`, `start.sh`, README).

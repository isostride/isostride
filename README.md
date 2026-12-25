# IsoStride

IsoStride analyses your running metrics: pace, heart rate, cadence, ground contact time, vertical oscillation, step length, power, leg spring stiffness and every other number your watch writes into its files (vertical ratio, Form Power, respiration rate, the fields of apps such as Stryd), each with its name and unit as the file gives it. It compares like with like. You choose a **block**: a rule such as "the fastest 5 minutes with the heart rate above 160", "laps of 3 to 5 km" or "the runs since March", or a stretch of route or a workout lap the app found in your runs. The app selects every segment the block describes in your history and checks two things:

- **Comparisons:** whether a metric changes over time within that block.
- **A/B comparison** (a tab of Comparisons, on the items chosen there): whether two groups of instances differ, for example two pairs of shoes, two watches or a technique cue. The answer comes with a 95% interval and the noise level of your own data.

It also measures your running technique from a video filmed from the side (**Motion**): cadence, contact and flight time, the angles of the joints and where the foot lands. A video tied to a run is one more sensor of it, beside the watch.

It is an analysis tool first, with a training log beside it: the **Log** holds your runs in a calendar and what you measure of yourself, such as the resting and maximum heart rate, the heart rates of the lactate and aerobic thresholds, the threshold pace, the critical power, VO2max from a lab or a test, your weight, and the heart rate, pace and power zones. Each measurement holds from its day until the next, so every run is analysed with the values of its own day, and measuring today does not rewrite last year. A **planner** sits beside the log: workouts built step by step, put on the Log's calendar and set against the runs done, and plans of weeks; with a COROS account connected they come from and go to COROS Training Hub and the watch. It has no feed or sharing.

The app runs entirely in the browser. There is no server and no account, and nothing is sent anywhere. Your FIT files and everything derived from them stay in a folder on your computer.

If you want an AI agent on your computer, such as Claude Code or Claude Desktop, to read and change that folder as the app does, connect the local MCP server: [apps/mcp/README.md](apps/mcp/README.md). It is off until you connect it, and what the agent reads goes to its model.

## Demo

To look around before any file is at hand, open [app.isostride.com/?demo](https://app.isostride.com/?demo) (the site's *Try the demo*, or the button on the app's first screen). The app opens on two years of training of a sample runner with a critical pace of about 3:15 /km: easy runs, sessions, tempo, long runs, hills, races from 800 m to the half marathon, tests of the critical speed, a cold, an injury and a week of holidays, with gear, tags, segments and saved analyses. Nothing is downloaded: the runs are generated in your browser as FIT files, imported as any folder is, and kept in the browser's own storage (about 300 MB), so the demo opens at once the next time and gets the days since. The last months come first, in a few seconds; the earlier history is added behind the open app. A bar on every screen says the data are a sample runner's; *Use your own data* leaves the demo and removes its data from the browser. Integrations are off in it.

`npx tsx --tsconfig tsconfig.json scripts/make-demo.ts <folder>` (in `apps/app`) writes the same demo into a folder on disk.

## Repository

A monorepo (npm workspaces):

| Folder | What |
| --- | --- |
| `apps/app` | the app (Next.js, static export), its tests and checks; served at app.isostride.com |
| `apps/site` | the site (Next.js, static export); served at isostride.com |
| `apps/mcp` | the MCP server: an AI agent on your computer works on the data folder ([apps/mcp/README.md](apps/mcp/README.md)) |
| `packages/core` | the logic the app and the MCP server share: reading and writing the folder, import, models, statistics, planner |
| `sensor` | the IMU sensor module: firmware, shared C core, hardware ([sensor/README.md](sensor/README.md)) |
| `infra` | Terraform: Route 53, CloudFront, S3, the certificate and the deploy role ([infra/README.md](infra/README.md)) |
| `.radical` | the model of the system: requirements, decisions, scenarios |

From the root: `npm run dev` (the app on localhost:3000), `npm run dev:site` (localhost:3002), `npm run build`, `npm run check` (the app's full check). Each push and pull request runs `npm run check` on GitHub, and a push to `master` that passes it is deployed (`.github/workflows/deploy.yml`, CI/CD; the test FIT files come from a private bucket, see `infra/README.md`). A pull request from a fork gets no access to that bucket, so its check cannot pass there: a maintainer pushes its branch into this repository, where it is checked.

## Requirements

- **Chrome, Edge or Opera** on a desktop. The app needs the File System Access API (`showDirectoryPicker`). Firefox and Safari get a "not supported" message.
- Node.js 26 (`.node-version`), to build or run it locally.

## Getting your data in

1. Export your runs as **FIT** files: from COROS (the COROS app or Training Hub: open an activity and choose Export → FIT), from Garmin Connect (an activity → ⚙ → Export Original) or any watch that writes FIT. Put the files in one folder, either directly or in a `fit/` subfolder. A Garmin set to *Smart recording* (a record every few seconds) works as well as one recording every second.
2. Open the app and click **Choose data folder**. The browser asks for read and write access once. The app remembers the folder and asks again only if the browser drops the permission.
3. Click **Import folder**. Each FIT file is imported once. If you add new files later, import again: only the new ones are processed. A file that cannot be read (damaged, or not a run) is skipped and listed with the reason.

The app writes its own data next to your FIT files, in `.isostride/` (hidden in Finder: ⌘⇧. shows it). Data that an earlier version left in `strideprism/` is moved there when you open the folder:

```
<your folder>/
  *.fit or fit/*.fit             your exports, never modified
  .isostride/
    user/                        what you entered
      gear.json                  shoes and heart-rate sensors with dates
      run-tags.json              workout type and technique cue per run
      block-definitions.json     your blocks and their tolerances
      settings.json              the zones of your metrics, the load model and your measurements by day
      day-notes.json             your notes of days, one a day
      plan.json                  the planner: its library of workouts, the planned days and the plans of weeks
    derived/                     everything computed from the FIT files, rebuildable at any time
      manifest.json              which files were imported, schema and algorithm version
      runs/<id>.json             samples per run (columnar JSON)
      runs-index.json            one row per run with its context
      metrics.json               every metric your runs hold, with its name and unit
      segments.json              route segments found in your history
      block-instances.json       every instance of every block, with why it was accepted or not
      recommendations.json       suggested blocks
      day-state.json             the load of the previous 3 and 7 days, and the form
      load-summaries.json        what the load models need of each run, so a change of model reads no run file
      stamp.json                 the state of the data the cache was computed for
      cache/                     rule segments and curves, computed once for that state
```

**Recompute everything** (on the Log screen) deletes `derived/` and rebuilds it from the FIT files; deleting `derived/` by hand and importing again does the same. Use it after an update that changes the algorithms; the app tells you when that is needed. It never touches `user/` or your FIT files.

## Screens

The app fits the device, from a phone to a wide screen. On a phone (in Chrome for Android) the screens are a tab bar floating over the bottom of the page (Workouts, Comparisons and Settings under its last tab, *More*), with the search in the bar at the top; no screen scrolls sideways, wide tables scroll inside their card, and a calendar week is seven compact days with its totals under them.

- **Log:** your training log. Your runs as a calendar of weeks (Monday to Sunday, each run a tile opening it, the week's distance, time, runs and pace at the end of the row) under the weeks at a glance (this week against the 4 weeks before, the distance of the last 12 weeks as bars). Search by words (title, note, type, shoes, date such as "october" or "2026-10"), workout type or distance; go to a month or back to today. *List* shows the table of runs, where you tag them (title, workout type, technique cue, shoes, note). In the calendar your measurements and your notes of days stand on their days beside the runs (*Measurements and notes* in Settings › Screens › Log hides them); a day's *+*, or a measurement, opens the day: pick what you measured from tiles, each with the value that held that day, type the value (zones as boundaries or as % of the maximum heart rate, the reserve, the LTHR, the threshold pace or the critical power, previewed as zones), and edit, move or remove what is there. At the top of the opened day you write its note, e.g. that you were ill; it is of that day alone and changes no figure. A video analysed on the Motion screen stands on the day it was recorded, with its score, and opens its analysis (*Videos* hides them). Planned workouts stand on their days too (*Plan* hides them): their distance and time, and on a day gone by how the run of the day went against them (done as planned, short, beyond, missed), the run lapped once a step of the workout taken first; drag one to another day, today or later, to move it, with Alt (⌥) to copy it, and *Undo* in the notice puts it back; a week whose load rises more than 30 % over the 4 weeks before is marked, and the race day of an applied plan stands on its day; the calendar button of today and of a day to come opens its plan (a day gone by takes no new one).
- **Plan:** the plans of weeks. Over them, the load of the 8 weeks gone by against the 8 planned (a week of a load jump marked) and the forecast of fitness, fatigue and form to the race day (else the last day planned), with the form on that day. A plan has its phases and a workout per day in a grid with each week's totals, dragged to another day (with Alt to copy, *Undo* to put it back), saved as you change them, applied to the Log's calendar from a Monday or to end in the week of a race (the race day kept), asking before it overlaps another application; each application shows, week by week, what was due, done as planned, short, beyond and missed, and the distance run against the distance planned. On a phone each week of the grid is a list of its days. The side menu tells, under Plan, how much of the plan running now was run and the next workout.
- **Workouts:** The library of workouts, each built step by step as on COROS Training Hub (warm-up, run, recovery, cool-down and repeats, each ended by distance, time, climb or the lap button and held at a heart rate, pace, effort pace or power as a zone, % of the threshold or a range; other sports as minutes), with its time, distance and load estimated from your thresholds of today (a heart-rate step at the pace your own runs of the last 90 days held at that heart rate) and what COROS would refuse, put on a day, or compared in *Compare the runs done*: the reps of every run lapped as its steps, rep by rep; an empty library offers an easy run, a tempo run, intervals and a long run to start from. The side menu tells how many workouts the library holds; it stands between Plan and Segments.
- **Run:** everything on one screen: one chart with up to four metrics laid over each other, each line on its own scale, the map and the laps on its right, and under them the min, avg and max of the metrics shown. Zoom with the mouse wheel at the pointer, on the chart or the map; drag the map or the overview strip to move along the run, and the chart follows. What the chart shows is the selection: drag on the chart, scroll, move the map or click a lap, and the statistics below are those of the range shown; the ✕ goes back to the whole run. Make a block of it from the Chart menu. The zones you set in Settings colour each metric's band. The whole view (range, metrics, lines, axis, smoothing, map) is kept in the link and remembered for each run, so a reload or coming back shows it as you left it. A run done as a workout planned on its day names each lap by its step (warm-up, rep 3 of 6, recovery, cool-down) and marks whether it held the intensity asked (✓, ↓ under, ↑ over); a run of reps can be kept as a workout of the library with *Save as workout*.
- **Comparisons**, in two tabs. *Segments*: every segment you kept, with the part of each run it takes, its efforts, the runs they are in and the latest, opened in *Comparisons* by its row; the segments found in your runs to keep or dismiss; *New segment*. *Comparisons*: choose the data and analyse it in one place. *+ Add block or run* opens a picker: build a block from a rule (whole runs, laps, the fastest stretch of a length, or a steady stretch; in which runs; what the segment must meet on average and at every moment), with the segments it selects counted as you type; or take one of your kept blocks, a block found in your runs (a route segment you ran at least 5 times, a lap set up in at least 3 workouts), or a single run. Up to four items are compared for several metrics over time, raw or corrected for pace, each block with its trend line, noise threshold and verdict, its segments listed and ranked, and a curve of the bests by length of time with an estimate, each in its own tab: *Trends* (the charts over time, the table of changes, the verdicts), *Segments* (ranked) and *Pace / power curve*, where *Speed* draws the fastest stretches as a pace (with predicted race times and critical speed), *Power* the highest average power (with critical power and W′); the estimate's parameters stand under the chart, and the table of bests opens the run of each one with its stretch selected. A block built from a rule lives in the link; *Save* keeps it in the folder.
- **A/B** (a tab of Comparisons): two groups of an item's segments by shoes, heart-rate source, watch, workout type or technique cue, with the difference, its interval and warnings (too few instances, groups not interleaved in time, mixed watches).
- **Statistics:** your training as a pivot table. Its rows and its columns are each a hierarchy of levels: the time (week, month, year, the month of the year, the weekday) or a dimension of the runs (workout type, shoes, watch, heart-rate source, your own kinds of tag). Its values are a measure by an aggregate: the runs counted, distance, time, load, heart rate (weighted by time), pace (weighted by distance) and temperature of the runs; a value of the Log (weight, resting heart rate…; the threshold pace and power the model's where the Log leaves them to the runs); the fitness, fatigue, form and ACWR of the load model; the fitness markers of Capacity week by week (critical pace and D′, critical power and W′, VDOT, the predicted 5 km, 10 km, half marathon and marathon); each as a sum, mean, median, min, max, first, last or the change from the period before. Its filter takes dates and the runs by their dimensions. A group of rows folds with its subtotal on its own row, a group of columns has its subtotal after its members, *Overall* closes both; a cell with nothing is a dash. With a level of time in the rows the values are charted over it, the other levels their series: a head of the table adds its value to the chart or takes it off, several on one chart each unit on its own scale (the first's ticks on the left, the second's on the right), drawn as lines, areas, bars, stacked bars, points, or a pie of the parts of a sum or a count, as set in the pivot's fields; without one, a sum or a count is still a pie of its parts (the distance by shoes). The pencil on the pivot's chip opens its fields, and *+ New pivot* opens them at once, with no value yet; the pivot lives in the link, is saved under a name and a description (`user/pivots.json`), and exported as CSV. The screen opens with the saved pivots, and a few suggested ones to keep with a click (weekly training, distance by shoes, body by month, capacity by month…).
- **Fitness**: what your runs say about you, laid out by what each model rests on, with its assumptions checked against your data. The screen stays simple: a model shows its name, its number, its chart and how far it can be trusted (reliable, rough, not reliable); *Why?* beside it opens the rest — why it has that trust, its assumptions with what your data show, what it rests on, what it is and how to read it. *Overview* is the map of the models: a lane per kind of evidence, a line from each model to what rests on it, no model being more reliable than what it rests on. *To do* lists what you can do so the models work — what to set, record and run, and what comes with time — each with the models it holds back and where it is done. *Load* (from every run): fitness, fatigue and form with the acute:chronic ratio; each week's load, monotony, strain and ramp rate; the time in your heart rate zones. *Capacity* (from your all-out efforts): the best efforts of 2–20 minutes with the evidence that each was all-out (the heart rate in it, the run it comes from), then critical speed and D′, critical power and W′, the predicted race times and VDOT, all fitted to them. *Aerobic* (from everyday runs): the efficiency factor, the decoupling of long runs, the pace your runs hold at a heart rate you set, month by month, VO2max from heart rate and Uth's ratio. *Response*: Banister's model fitted to your own performances. *Model*: how a run's load is counted (Banister TRIMP, Edwards TRIMP, rTSS or Power TSS, the threshold pace and critical power taken from the curve of the last 90 days unless you set them), your resting and maximum heart rate, and the time constants; saving recomputes every load. Each run shows its load and the form that morning, each week of the calendar its load, and the context of the segments the load of the 3 and 7 days before.
- **Settings**, in tabs: *Models* (the load model, the curve, the time constants; the heart rates and thresholds shown as they are today, each with since when it holds and a way to measure it again in the Log), *Metrics* (every metric your files hold, its zones and which way is better for each: the zones the same at any fitness, such as cadence and ground contact time, typed here; those that change with fitness, heart rate, pace, power, effort pace and efficiency, measurements in the Log, shown here as they are today; Comparisons word a change as better or worse only where that is known or set by you, otherwise only as higher or lower), *Gear* (shoes and heart-rate sensors with the dates you used them), *Tags* (workout types and technique cues) and *Motion* (what the analysis of a video starts from: your height, the camera, the frames looked at, how sure the network has to be that it sees a person; what the score of the technique is given by, that is the range of each metric that gets all the points and how much each area counts, with the defaults beside them; and the networks this browser keeps). Kept in `user/`. *Data* holds, under the COROS account, the planner's COROS: import your COROS calendar, library and plans (pick which; the calendar alone at first, the library being slow to read), and send what you planned here back to COROS and the watch; what changed both here and on COROS is listed to take COROS's version or keep yours.
- **Motion:** your running technique from a video filmed from the side. Choose a video, set your height (kept in Settings › Motion) and the part to analyse; neural networks find your body in every frame (in the browser), and the screen shows cadence, contact and flight time, the angles of the joints, where the foot lands, how the pelvis slows down, and an evaluation with advice. The video plays with the skeleton on it and stops on the landings; the ruler measures the distance between two joints, also of two moments. Tied to its run, an analysis stands beside what the watch wrote for that part of it, and the run holds its results as metrics of one more sensor, *video* (cadence, contact time, trunk lean, the score…) at the seconds of the recording: on the run's chart, in segments, Comparisons, zones and exports. The video and the analysis stay in `.isostride/motion/`.

The logo (and the folder's name under it) opens the Data folder screen: what the folder holds, import, recompute, another folder, the files that could not be read; Back and Forward sit beside it. Search with ⌘K or Ctrl+K. The theme is light, dark or follows the system; it and the map background are set in Settings, Display.

## Development

```sh
npm install                      # at the root: every workspace
npm run dev                      # the app's dev server on http://localhost:3000
npm run build                    # both static exports, into apps/*/.next-build/
npm run build:mcp                # the MCP server, into apps/mcp/dist/
npm run typecheck
npm run check                    # the app: tests + e2e + metrics, then radical check against the architecture model
npm run codeql                   # GitHub's static analysis on this computer (needs the CodeQL CLI)
npm test -w @isostride/app     # the app's unit and integration tests (Vitest)
npm run e2e -w @isostride/app  # its end-to-end tests (Playwright: Chromium, plus WebKit for the not-supported message)
```

The first `npm run e2e` needs the browsers: `npx playwright install chromium webkit`.

Most tests read real FIT files from `apps/app/test_data/coros_fit_2026/`. That folder holds personal health data, so it is not in the repository. Without it, the tests that need it fail.

The tests of Motion read what was computed from real videos, in `apps/app/test_data/motion/`: personal data too, and not in the repository. The networks (about 520 MB) are not in it either: the app reads them from `/models/` on its own host, where they are put once by hand; `apps/app/scripts/static-server.mjs` serves them from `test_data/motion/models/`. Without them the screen opens, but a video cannot be analysed, and the test that runs the networks is not among the tests.

### Static analysis

GitHub's CodeQL checks the code, the scripts and the workflows on each push and pull request, and once a week on `master` (`.github/workflows/codeql.yml`; its rules in `.github/codeql/config.yml`). Any finding fails the check. The findings are in the repository's Security tab, which its maintainers see. The sensors in `.radical/sensors/` count them, and how much of the code was read, for the fitness functions of the architecture model. `npm run codeql` runs the same analysis here in about a minute and lists what it finds. It needs the CodeQL CLI on the `PATH` or its path in `CODEQL`. Without the CLI, `npm run check` judges by the pipeline's last measurement.

### Architecture model

The architecture model lives in `.radical/model/`. It holds requirements, scenarios, fitness functions, ADRs and a C4 model. `.radical/radical.json` binds the tests to the scenarios and fitness functions they verify, and binds each model element to its source paths. `npm run check` records the measurements the tests produce, such as import time, recompute time and external network requests, as the model's metrics. It then reports which requirements are verified.

Code layout:

| Path | What |
|---|---|
| `app/`, `components/` | pages and UI (main thread) |
| `workers/pipeline.worker.ts` | the Processing Worker: import, recompute, context, blocks, rules computed on demand, pace curves |
| `packages/core/fs` | folder access and the manifest |
| `packages/core/ingest` | FIT parsing and import |
| `packages/core/prepare` | 10 s windows, route segments |
| `packages/core/context` | gear, tags, day state |
| `packages/core/blocks` | block definitions and rules (types and pure helpers) |
| `packages/core/detection` | segments of a block in a run, recommendations |
| `packages/core/compare`, `packages/core/stats` | trend, A/B, regression and bootstrap |
| `packages/core/curve` | pace curve and its estimate |
| `packages/core/demo` | the demo runner: the plan of two years, each run second by second, its FIT file |

All heavy processing runs in the worker. An architecture test fails if main-thread code imports the processing modules.

## License

[MIT](LICENSE). The geist fonts in `apps/*/public/fonts` are under the SIL Open Font License (`LICENSE.txt` beside them).

---
id: "8d04762f-4c1c-468b-8e99-b6fb65dfa133"
type: "need"
label: "Strideprism MVP – specification"
kind: "brief"
source: "Radical Forge"
---

Strideprism MVP – specification
18 Nov 2026
1. Goal and scope
The MVP must prove one thing: comparing blocks within the same context detects changes in running that watch averages do not show.
The MVP user is a single runner working on their own COROS FIT files, locally on their own computer.
The MVP supports three scenarios:
1.  Trend on a fixed route. How heart rate and form change on the same stretch of the long run, at a similar pace.
2.  Trend of a repeated workout. How the 25-minute tempo run changes: pace, heart rate, form and drift within the effort.
3.  Effect of a change. What new shoes changed, under the same conditions before and after.
2. Concepts
The block is the smallest unit of comparison. A block is a fragment of a run together with its context, not just a stretch of route.
Concept
Meaning
Block definition
A recipe that says which fragments of a run qualify, e.g. “25-minute tempo” or “promenade northbound, pace 4:45–5:15, at least 8 minutes into the run”
Block instance
A specific fragment of a specific run that meets the definition, with its context stored
Context
Everything that decides whether two instances may be compared. It has four layers (below)
Metric provenance
Which device and which algorithm produced a number. Wrist heart rate and arm-band heart rate are two different series
Noise threshold
The normal spread of a metric between instances under the same conditions. A difference below the threshold is not a result
The four context layers of an instance:
• The block itself: pace, grade, duration, direction on the route, the profile of metrics inside the block.
• What came before: minute and kilometre of the run, effort in the 2 minutes before the block, position in the workout structure.
• The run: shoes, heart rate sensor, workout type, technique cue.
• The day: load from previous days, temperature.
A trend is a series of instances of one definition over time. An A/B comparison is two sets of instances of one definition that differ in one context field.
3. Data model
Raw data is immutable, and everything derived can be rebuilt from it from scratch. Block definitions and rules will change, so no result may be the only copy.
Entity
Kind
Key fields
Run
raw
start time (key), source file, device, distance, duration
Sample
raw
run, timestamp (1 s), speed, heart rate, cadence, ground contact time, vertical oscillation, step length, power, altitude, GPS position, temperature, effort pace, leg spring stiffness
Lap
raw
run, start, end, duration, distance
Gear
user-entered
name, type (shoes, heart rate sensor), date range of use
RunTag
user-entered
run, workout type, technique cue, shoes (override), note
Window
derived
run, 10 s window, metric means, quality flags
RouteSegment
derived
reference track every 10 m, length, number of runs
BlockDefinition
user-entered or recommended
name, type, parameters, tolerances, origin (manual, recommendation)
BlockInstance
derived
definition, run, start, end, four context layers, metric means, per-minute profile, status (accepted, rejected with reason)
DayState
derived
date, load from the previous 3 and 7 days, days since the last hard session
Principles:
• Resolution levels: sample → step → window → block → run. The step level is empty in the MVP and waits for the sensors of step 2.
• Provenance: every metric in Sample records its source device. A device change starts a new series.
• Versioning: every derived table records the version of the algorithm that produced it.
• Place is optional: a run without GPS still produces blocks based on workout structure.
4. Functional requirements
The MVP has 15 requirements in four groups.
Import
• F1. Import FIT files from the chosen folder. Re-importing the same run does not create a duplicate (key: start time).
• F2. Read all fields from section 3, including COROS developer fields (effort pace, leg spring stiffness) and laps.
• F3. Quality flags on 10 s windows: stopped, first 150 s of the run, grade, missing sensor signal.
Context
• F4. Gear register with date ranges. Shoes and sensor are assigned to runs automatically by date, with an override for a single run.
• F5. Run tags: workout type, technique cue, note.
• F6. Day state computed from the user's own data: load from the previous 3 and 7 days and days since the last hard session.
Blocks
• F7. Three types of block definition: route segment (GPS), workout structure element (a lap of a given duration or distance), steady fragment within a given pace range.
• F8. Manual creation of a definition from a fragment selected on the run's chart or map.
• F9. Recommendations: the system proposes a definition when it finds at least 5 instances of a route segment or at least 3 workouts with the same structure.
• F10. Automatic detection of instances in historical runs and in every newly imported run.
Comparisons
• F11. Trend: a series of instances of one definition over time, for a chosen metric, filtered by context fields.
• F12. A/B comparison: two sets of instances that differ in one context field. The result is the difference, an uncertainty interval and a verdict against the noise threshold.
• F13. Profile inside the block: overlaid per-minute profiles of selected instances.
• F14. Transparency: every result shows the list of instances that went into it, plus the rejected ones with the reason for rejection.
• F15. Export of instances and results to CSV.
5. Comparison rules
A comparison works in two steps: first strict matching of conditions, then a model correction only for the residual pace difference. The result is always shown in both versions: raw and corrected.
The default matching tolerances come from the preliminary analysis of 18 Nov 2026, and the user can change them in the block definition.
Condition
Default value
Pace
the same band, 30 s/km wide
Grade
effort pace differs from pace by at most 4%
Route segment
at least 90% of points within 30 m of the reference track, same direction
Pace steadiness within the block
coefficient of variation of speed below 0.15
Effort before the block
mean speed over the 2 minutes before the block within 12% of the block's speed
Block start (for heart rate)
at least 8 minutes after the start of the run
Other rules:
• Minimum length depends on the metric. Ground contact time, cadence, vertical oscillation and step length: at least 60 s. Heart rate: at least 4 minutes. A shorter block yields a result only for the metrics that meet their threshold.
• Minimum number of instances. Trend: at least 5. A/B comparison: at least 4 on each side. Below these numbers the system shows the points without a verdict.
• Noise threshold. Computed for each metric and definition as the standard deviation between instances in the same context. In the preliminary analysis, ground contact time at a fixed pace varied between runs by about 2–3 ms; the value is to be confirmed on the full data.
• A/B verdict. “Change” when the uncertainty interval of the difference excludes zero and the difference exceeds the noise threshold. Otherwise “no detectable change”.
• Device change. Instances from different sensors form separate series and are not joined by a trend line.
• Warning about confounding with the fitness trend. When groups A and B do not interleave in time (e.g. shoes changed once and for good), the result carries a warning and a suggestion to rotate.
• Nesting. Blocks may overlap, but one fragment of a run enters a given comparison only once.
6. Interface
The MVP is a browser application with six screens. On first launch the user picks the data folder; later launches open the same folder.
Screen
What it shows
What you can do
Runs
List of runs, import status, assigned shoes and tags
Import the folder, correct a run's context
Run
Metrics over time, map, detected block instances
Select a fragment and create a block definition from it
Blocks
Definitions with instance counts, system recommendations
Accept or reject a recommendation, change tolerances
Trend
Instances of one definition over time, noise threshold, gear changes as vertical lines
Choose the metric and context filter, open the list of instances
A/B comparison
Difference with uncertainty interval, verdict, warnings, overlaid per-minute profiles
Choose the context field that splits the groups
Gear and tags
Register of shoes and sensors with dates, tag dictionary
Add gear, change a date range
Hovering over any point on a chart shows the full context of the instance: run, date, pace, direction, minute of the run, shoes and sensor.
7. Architecture and technology
The MVP is a React/TypeScript/Next.js application that runs entirely in the browser. The user points it at a folder on disk; the application reads FIT files from it and writes all its data there. There is no server and no database, and the data never leaves the computer.
Limitation: folder access (File System Access API, showDirectoryPicker) works in Chrome, Edge and Opera. Firefox and Safari do not support it (caniuse, as of 18 Nov 2026).
Layer
Choice
Rationale
Application
Next.js with static export, React, TypeScript
No server; the same model as Radical Studio; can be published as a plain web page
Data access
File System Access API, folder handle remembered in IndexedDB
The folder is picked once; on reopening it is enough to confirm access
FIT parser
Official Garmin FIT JavaScript SDK
The official SDK of the FIT format; reading COROS files with developer fields is to be confirmed at the start of stage 1
Processing
TypeScript in a Web Worker
Import and recomputation do not block the interface
Statistics
Own TypeScript module: linear regression, bootstrap for uncertainty intervals
The methods needed are simple and require no external libraries
Charts and map
To be chosen in stage 5
Requirement: selecting a range on a chart and a stretch on the map
Storage
Files in the user's folder (layout below)
The data is portable, readable and can be versioned or synced with any tool
Data flow:
1.  Import: new FIT files in the folder → Run, Sample, Lap.
2.  Preparation: Sample → Window with quality flags; GPS tracks → RouteSegment.
3.  Context: Gear, RunTag and DayState joined to runs by date.
4.  Detection: BlockDefinition + run data → BlockInstance with four context layers.
5.  Write: the results of steps 1–4 go to the folder as denormalized files.
6.  Analysis and presentation: trend, A/B comparison and noise threshold computed in the browser from the instance files; the screens of section 6 and CSV export.
The “Recompute everything” action rebuilds steps 1–5 from scratch from the FIT files.
Data folder layout:
my-folder/
  fit/                     # the user's FIT files, never modified by the app
  strideprism/
    manifest.json          # schema and algorithm versions, list of imported files
    user/                  # user-entered data, never recomputed
      gear.json
      run-tags.json
      block-definitions.json
    derived/               # derived data, fully rebuildable
      runs/<id>.json       # one run: samples and 10 s windows, columnar
      runs-index.json      # one row per run, with context
      segments.json
      block-instances.json # one row per instance, with full context
      day-state.json
Storage rules:
• Denormalization. runs-index.json and block-instances.json hold every field needed for trends and A/B comparisons (shoes, sensor, tags, day state), so the analysis screens do not open individual run files.
• Two directories, two rules. user/ is the only source of manually entered data and the application never overwrites it on recomputation. derived/ can be deleted entirely.
• Version mismatch. When the algorithm version in manifest.json is older than the application's, the application offers to recompute.
• Format. Columnar JSON (one array per field), about 100–300 KB per run. Moving to Parquet is an open decision (section 11).
All code is in TypeScript. Tests run on a few sample FIT files with hand-checked expected values.
Repository structure:
strideprism/
  app/              # Next.js pages (the screens of section 6)
  components/       # charts, map, tables
  lib/
    fs/             # folder access, reading and writing files, manifest
    ingest/         # FIT parser, import, deduplication
    prepare/        # 10 s windows, quality flags, route segments
    context/        # gear, tags, day state
    blocks/         # definitions, instance detection, recommendations
    compare/        # matching, pace correction, noise, A/B, trend
    stats/          # regression, bootstrap
  workers/          # Web Worker for import and recomputation
  tests/            # tests and sample FIT files with expected values
8. Out of scope for the MVP
The MVP deliberately leaves out everything that is not needed to test the method on one runner.
• Own IMU sensors and video analysis (step 2 of Strideprism).
• Per-step data and left/right leg split.
• Accounts, multiple users, cloud hosting, a mobile app.
• Automatic sync with COROS, Garmin or Strava; the MVP imports from a folder.
• Weather from an external source, sleep and HRV. The watch temperature serves only as an approximation.
• Training plans and advice. The tool shows what changed, not what to do.
• Sports other than running.
9. Acceptance criteria
The MVP is done when it meets all seven conditions on the author's data (runs since 3 Aug 2026).
1.  Import. All historical runs import without errors, and a repeated import adds no records.
2.  Recommendations. The system proposes the seaside promenade segment (about 1.1 km) and the 25-minute tempo on its own, without hints from the user.
3.  Agreement with the preliminary analysis. The heart rate trend on the promenade segment in the 4:45–5:15/km band reproduces the result of 18 Nov 2026: 34 steady passes, heart rate 149–154 in August and September and about 135 on 14 Nov.
4.  Shoe scenario. The A/B comparison for two pairs of shoes returns a difference, an uncertainty interval and a verdict, and shows a warning when the groups do not interleave.
5.  Negative test. An A/B comparison on a random split of runs returns “no detectable change” in at least 9 of 10 trials.
6.  Transparency. For every result the list of accepted and rejected instances can be opened, with the reason for rejection.
7.  Reproducibility. The “Recompute everything” action rebuilds the derived data directory from scratch from the FIT files and gives the same results, while user-entered data stays untouched.
Success criterion for the whole of step 1, beyond the software itself: within 4–6 weeks of use the tool detects at least one change in the author's running that is larger than the noise.
10. Delivery stages
Five stages, about 8–11 weeks of spare-time work in total. The estimates are rough.
Stage
Scope
Requirements
Time
1. Data foundation
App skeleton, folder access, FIT import in a Web Worker, file writing, 10 s windows, quality flags, gear and tag register
F1–F6
2–3 wks
2. Blocks
Three definition types, instance detection, instance context, recommendations
F7, F9, F10
2 wks
3. Trend
Strict matching, pace correction, noise threshold, profile inside the block
F11, F13, F14
1–2 wks
4. A/B comparison
Verdict, uncertainty intervals, warnings, negative test
F12
2 wks
5. Interface and release
Six screens, manual block creation, export, repository with instructions
F8, F15
1–2 wks
The results of stages 1–4 are checked by tests on sample FIT files before the full screens exist. Collecting data for the shoe scenario (rotating two pairs) is worth starting in stage 1, because it takes several weeks of runs.
11. Open decisions
Six things need the author's decision before the relevant stage starts.
[ ] List of shoes with dates of first use (needed for scenario 3; before stage 1).
[ ] Exact date of the switch from wrist heart rate to the arm band (the preliminary analysis assumed about 15 Oct 2026; before stage 1).
[ ] Source of files: manual export from COROS into the folder, or a download script (before stage 1).
[ ] Format of derived files: columnar JSON or Parquet (before stage 1; JSON is enough for a few hundred runs).
[ ] Open-source licence: permissive (MIT, Apache 2.0) or copyleft (AGPL) (before release).
[ ] Language of the interface and documentation: Polish, English or both (before stage 5).

Decisions made with the runner after the specification, summed up by the model:

- The runner chose to support only Chromium browsers (Chrome, Edge and Opera) and, in any other browser, to show a clear message that the browser is not supported instead of starting the application.
- The runner set the time budgets for processing the runs: importing one run within 5 s, and recomputing everything within 15 min in total.
- When a FIT file cannot be imported, the runner wants it skipped while the import of the other files goes on, shown on the Runs screen with the reason, and tried again on the next import.
- The runner wants blocks found not only by route but also as logical blocks independent of the route, such as a time trial run on two different routes.
- For logical blocks the runner chose three kinds: a COROS test recognised by its structure, a block by workout type tag, and an effort such as a time trial.
- For the route map the runner chose an OpenStreetMap tile background switched on in settings, accepting that the tile server then learns the area of the route shown, as the one exception to the data staying on the computer.
- For a block whose efforts start early in the run, the runner accepts heart rate measured from a later minute of the block, provided every run of the block is treated the same way, kept as an attribute of the block.
- The runner wants blocks of efforts from a standing start, like a time trial or a test, with the start (standing or flying) as a block attribute that every instance of the block shares.
- The runner wants the Trend screen replaced by an Analysis screen where one or several blocks and runs are added and compared on the same charts.
- In Analysis the runner wants several metrics shown at once to analyse their changes, with trend lines and lines joining the points.
- The runner wants a running efficiency metric: speed relative to heart rate.
- The runner wants to be able to delete blocks.
- The runner wants to create their own blocks from criteria combined together and filtered in real time (title, tags and gear, ranges of distance, pace and time, dates and watch, heart rate and laps), each block saying whether its instance is the whole run or a lap.
- Since COROS FIT files carry no workout name, the runner chose a new free-text title field of a run, given on the Runs screen, so that a block criterion can match a fragment of the title.
- The runner wants deep analysis of the existing data, not only blocks and comparisons, with blocks no longer a screen of their own but computed on the fly from the data in Analysis.
- The runner wants an estimated pace curve beside the measured one, based on the research literature.
- The runner wants to define a block as the fastest stretch of a given length that meets conditions, such as the fastest 5 minutes with heart rate above 160, or the fastest 10-minute stretch of each run since a given month.
- In Analysis the runner wants the system to pick every segment that a block selects and use them all, the runner then working with that data as before.
- The runner wants a click on a point of an Analysis chart to open the run that the point comes from.
- On the Run screen the runner wants the metrics overlaid on one chart, the min, max and avg of each metric in a selected stretch, and the chart zoomed in and out.
- The runner wants the whole Run screen visible at once, using the width of the screen: the route map on the right of the chart and the statistics of the metrics across the full width below them.
- On the Run screen the runner wants no popup of the selection covering the metrics.
- The runner wants the statistics of a selected stretch of a run to show only the metrics chosen on the chart, not all of them.
- The runner wants zooming into a section of the run chart to zoom the route map to it as well.
- The runner wants the scales of the run chart worked out so that several metrics read well together on one chart.
- The runner wants to colour the different ranges of a metric on the run chart, with the ranges given in Settings.
- The runner wants default metric zones in place, for trying the app out.
- The runner finds blocks drawn on the run chart right away unreadable and wants them drawn only on demand.
- The runner wants to choose a lap as the selection on the run chart.
- The runner wants the run chart spaced by time or by distance, with two x axes.
- The runner wants a selection on the run chart to zoom to it automatically, without a separate click.
- The Run screen shows too much at once, so the runner wants the chart's settings, such as the bands and adding metrics to them, in a menu that slides in from the right.
- The runner wants the metrics to choose kept at the top, above the run chart.
- The runner wants the laps shown as horizontal bar buttons over the run chart, a click on one zooming to it as a selection does.
- The runner wants moving the window of the overview strip under the run chart, or selecting on that strip, to change the selection.
- The runner wants Whole run on the run chart to clear the selection of a lap too.
- The runner wants the plus and minus zoom buttons removed and the mouse wheel to zoom the run chart around the point under the pointer.
- The runner wants every zoom of the run chart to grow or shrink the window of the overview strip under it.
- The runner needs the mouse wheel to zoom the run chart visibly, on any mouse.
- The runner wants the actions to make a block from a selection or from the laps taken out of popups over the run chart, placed under the chart or in the menu on the right.
- The runner wants the selection of a run told in one place only, the selection widget at the bottom of the Run screen.
- The runner wants the Whole run button removed, closing the selection at the bottom bringing the run chart back to the whole run.
- For the run chart the runner chose three additions: a trend of the selection, smoothing that removes the noise, and the min and max marked with an average line.
- The runner wants the min and max points marked on the run chart to lie on its line.
- The runner wants the route map zoomed and panned, the run chart following it automatically.
- The runner wants the stretch of the route seen on the map shown whole across the full width of the run chart.
- The runner chose to merge the selection and the range shown on the run chart into one notion.
- The runner wants the selection widget of the Run screen fuller, with more information about the selection.
- The runner wants the statistics table of a selection laid out with one row per metric instead of one column per metric.
- The runner wants what belongs to one metric in the selection widget moved into that metric's row, the left panel keeping what belongs to the range itself.
- The runner wants the view of a run kept rather than reset, every setting of it encoded in its link.
- The runner wants a better Runs screen: a calendar of runs, statistics per week, and the weeks grouped by month.
- The runner wants the basics of browsing the calendar of runs and of searching for runs on the Runs screen.
- The runner wants the search filter of the Runs screen to stay in view while the calendar scrolls.
- The runner wants Analysis redesigned with its sections as separate tabs, the pace and power distribution being one tab.
- The runner wants Back from the Run screen to return to the previous screen, not always to the calendar.
- The runner wants a performance model chosen in Settings, such as TRIMP or one based on critical power, and chose the load models Edwards TRIMP, Banister TRIMP, rTSS from pace and Power TSS from critical power.
- The runner wants the form over time from the performance model (fitness, fatigue and form) on a tab of its own, with the models implemented correctly.
- The runner chose to replace the minutes of running of the 3 and 7 days before a run (load3 and load7) in the context filters and A/B with the load of the chosen model.
- The runner wants Analysis to open on all runs by default rather than on one block, and to take the full width of the screen.
- The runner wants Settings and Gear and tags merged into one Settings screen with separate tabs.
- The runner sees the A/B comparison as part of Analysis and wants it added there.
- The runner wants the performance models on a screen of their own in the main navigation (Runs, Analysis, Performance, Settings), with the form chart taken out of Analysis.
- The runner wants what is derived from the run files computed once and kept (cached, and denormalized where needed), not computed again each time a screen needs it.
- The runner asked for the Performance screen to be reviewed and given the missing models that help judge their performance (fitness markers, weekly load, intensity distribution, aerobic efficiency), each implemented correctly, to be judged later and reviewed again in further rounds.
- The runner asked for VO2max estimated from pace and heart rate on the Performance screen, beside the critical speed taken from their own best efforts.
- The runner asked for Banister's model with its weights fitted to their own performances, the fitness markers being the performances it can be fitted to.
- The runner found the Performance screen mixing every available model together and wants its models presented in a more structured way.
- The runner wants each Performance model to say what it depends on and whether its assumptions hold, for example that a power curve is worthless without all-out efforts of about 3 minutes.
- The runner wants the Performance screen simplified, every additional piece of information about a model moved behind its Why?.
- The runner wants the interface very modern, in line with current design trends.
- The runner wants the layout responsive, working well on mobile devices.
- The runner wants the charts and diagrams of the app improved, including a diagram of how the Performance models rest on each other.
- The runner found the tables visually poor and wants them improved.
- The runner wants a run added to a folder imported before to be imported by itself, without pressing Import.
- The runner wants the search popup (the command palette) redone, with colours and a better look.
- The runner wants Back and Forward buttons in the app.
- The runner wants the matters of the data folder (the folder, import, recompute) gathered in one place opened from the app's logo rather than on the Runs screen.
- The runner wants Clear selection at the top right of the run chart, not at the bottom among the selection's statistics.
- The runner wants the settings of how a run's chart draws moved to a Charts tab of Settings.
- The runner wants a mode, while viewing a run, that enlarges its map and colours the route by one chosen metric, the colour changing with its value, the map zoomable and the value shown at the point under the pointer.
- The runner wants to select part of a run, press one button and see similar segments of other runs to compare it with, on the same route or on another route of the same profile.
- The runner wants one screen holding every block, a section of its own after Runs in the menu.
- The runner wants one unified model of blocks, made in one way instead of five different ones.
- The runner wants confirmations, such as of a delete, in the app's own dialog instead of the browser's built-in popup.
- The runner wants Analysis to open empty, with the possibility to save analyses and to open the saved ones from a list on the screen.
- The runner chose to connect the analysis of a single run with the Analysis screen, renamed Compare, instead of keeping the two apart.
- The runner wants the thresholds behind the Why? checks of the Performance models not hardcoded but set in Settings.
- The runner wants the side menu visually richer, as it looked empty.
- The runner wants a Dashboard as the first section of the menu, showing the things most important to them.
- The runner questioned the separate charts of best pace and best power in Capacity, Best efforts, and chose one table with both bests for each length.
- The runner asked whether the power and pace curve belongs in Performance or in Analysis, and chose their own curve of the last 90 days in Performance, Capacity, with Compare keeping curves side by side.
- The runner wants a Save button in Settings shown only when something is changed and not saved.
- The runner wants a setup wizard, opened from Settings and run at the start, covering the settings, the choice of the load model and the import of the folder.
- The runner questioned the Chart button on the Run screen and chose to drop it, the efforts of their segments in the run shown as chips under the chart.
- The runner wants the setup wizard to open by itself at the first start.
- The runner wants the app served at app.isostride.com and a static site at isostride.com, and a stable CI/CD in which a check that passes on a branch also passes on its merge to master.
- The runner wants the app to work with watches other than COROS, such as Garmin, whose Smart recording stores samples less often than every second, fixed in the same change.
- The runner chose that every numeric field of a FIT file becomes a metric.
- For a metric whose better direction the app does not know, the runner chose neutral wording plus a setting in which they say which way is better.
- The runner chose to raise the JavaScript budget of a route when the screens outgrew it (to 220 KB at first).
- The runner chose to scale the time limit of a unit test by the speed of the machine running it.
- The runner wants the site written in plain statements without AI-like slogans: open source, local with no data in a cloud, deep analysis of metrics and performance modelling on known models, not a replacement for a training log, and why it exists, since most running apps are training logs with limited analysis and comparison.
- The runner wants the site's home page measured too and no layout shift at all (CLS 0), checked on every screen.
- The runner found the end of a run's chart missing its pace where COROS draws it normally, and chose the run chart drawn second by second from the file as COROS draws it, segments, comparisons and models staying on 10 s windows.
- The runner wants the app versioned, 0.1 for now, the version shown in Settings, in the data folder, in the site's footer and beside the logo in the sidebar.
- The runner chose to raise the version by hand: one command sets the version in package.json, adds a changelog entry and tags the release on merge.
- The runner wants a piece of gear and a tag to be renamable once created.
- The runner wants one consistent way to add, edit and delete things across the app.
- The runner wants the app in English and Polish, with further languages possible later.
- The runner chose that numbers and dates follow the language in use.
- The runner wants the language taken from the browser at first and chosen in Settings and in the setup wizard.
- The runner wants a Polish version of the site's home page as well, written naturally rather than translated line by line.
- The runner wants the app to fetch their runs from their COROS account into the data folder, through the COROS MCP API.
- A fetch from COROS is limited to 50 files per user per 24 hours, so a fetch may stop before every run is downloaded.
- The runner wants to know what an import added, by a New mark on the runs or in a notification, and chose a run marked New until it is opened, for 7 days at most.
- The runner wants the Data folder screen renamed Data, and later moved to be the first tab of Settings.
- To find why the app is slow on an Android phone without a USB connection to a computer, the runner chose diagnostics run in the app on the device itself.
- The runner chose that on a phone the app reads its own files through a copy in the browser's private storage (OPFS).
- For comparing a workout with the previous one of the same lap layout, the runner chose the pair found automatically from the Run screen, with runs also addable by hand.
- The runner wants the back link of the Run screen kept but returning to whatever was shown before, as the back arrow does.
- The runner chose a more professional motto, An open platform for analysing your running training, the same in the app's splash and in the site's heading.
- The runner wants the site's text about its screenshots to say nothing about a made-up runner.
- The runner wants the Polish site's heading of the section on why IsoStride exists to ask plainly why, not what for.
- The runner wants the segment editor to offer an identical or similar layout of laps (such as every run with 3 × 10 min), both as the reps that make the segments and as a filter of the runs, chosen from a list of the layouts found, similar meaning the same reps whatever the warm-up, recoveries and cool-down.
- The runner wants the segment editor, a long form with too many fields, structured as a real step-by-step wizard, its matches listed only when opened.
- The runner wants one kind of best effort in the segment editor, by time or by distance, with no separate steady effort.
- The runner laid out the segment editor's steps: Period (the runs filtered by date), Run layout (the laps, where the reps are chosen), Segment (the whole run, a time or a distance), Further conditions (tags, shoes and the like), and a fifth step Name and save.
- The runner wants Compare's corrected and raw values replaced by one choice of evening out to the same pace, the metrics chosen once above the tabs for Trends, Efforts and A/B, the points joined with a trend line set in Settings, and no table of changes under the charts.
- With the metrics chosen once above the tabs of Compare, the runner chose that A/B gives a verdict for each chosen metric.
- The runner wants Clear selection of the run chart as an icon of its own, like two vertical handles as in video editing, wide enough to be seen, at the top right on the line of the metrics.
- The app runs entirely in the browser on the runner's own computer, with no server and no database, so the data never leaves the computer.
- Each run's samples are divided into 10 s windows holding the mean of each metric and quality flags.
- Route segments are derived from the runs' GPS tracks, each with a reference track sampled every 10 m, its length and the number of runs that pass it.
- A comparison first matches conditions strictly: pace in the same band 30 s/km wide, effort pace within 4% of pace, for a route segment at least 90% of points within 30 m of the reference track in the same direction, a coefficient of variation of speed below 0.15, and a mean speed over the 2 minutes before a block within 12% of the block's speed.
- Later launches open the same data folder, and on reopening the runner only confirms access to it.
- The runner chose to support only Chrome, Edge and Opera, the browsers that can open a folder, with a not-supported message in any other browser.
- The runner chose columnar JSON, one array per field, as the format of the derived files.
- The runner set a budget of at most 3 s for an analysis screen to recompute a trend or an A/B comparison with its bootstrap after a filter changes.
- The runner decided that a rejected block recommendation is remembered and not proposed again at the next detection.
- The runner wants a modern UI in a light or a dark theme, chosen by the runner or following the computer's theme automatically.
- The runner wants logical blocks found apart from the route, COROS tests being good candidates, recognised by the structure of their laps.
- The runner wants every metric the files hold offered everywhere in the app, the app adapting when the files hold fewer or more metrics.
- The runner wants the segment editor to make sense as a real step-by-step wizard, its step tiles laid out vertically so they do not shift as options change, and without the number of laps in a run as a condition.
- The runner found choosing the lap layout twice redundant and decided it is chosen only in step 2 of the segment editor, Run layout.
- On the Compare screen the runner wants the filters set apart from the views, the tabs styled as in the rest of the app, a sensible screen when no analysis is chosen, and the pace and power curve removed from the analysis of segments, as the Performance screen has it.
- On the Compare screen with no analysis chosen, the runner wants the saved analyses kept and listed as a proper table with a header, its whole row opening an analysis as on the Segments list, and one button to add a segment or run on the screen instead of two.
- On the Performance screen the runner wants a What if for experiments on form: the curve redrawn with an effort that did not happen, the form redrawn under loads that did not happen, and the fitted response model run over those loads.
- The runner wants to choose the curve model of pace and power (Riegel and critical speed, or the whole curve: Peronnet-Thibault for pace, the omni-domain model for power), the chosen model then used everywhere a curve or a predicted time is shown, fitted as an envelope with no best above it.
- The runner asked for reviews of the performance models for faults, gaps and improvements and had everything found done, including the new features beyond the fixes: the uncertainty of critical speed, D′ and the predicted times, and the D′ balance within a run.
- The runner asked for a review of the whole app, its models and beyond, and had every fault found fixed in turn from the first, among them how a FIT file of several sports is read, how gear added quickly one after another is saved, and how a lap of a distance that takes a whole half-minute is read in a lap pattern.
- The runner wants a part of a run selected and zoomed by touch on a phone, on the run chart, its overview strip and the small map, as a feature of its own.
- The runner wants a demo offered on the site that opens the app on sample data to show what it can do, generated in the visitor's browser rather than stored as files, and reached in production at the app's address with ?demo.
- The demo's runner is coherent on every screen: about two years of sensible data built around a critical pace of about 3:15 /km, so that the performance models read as reliable rather than rough.
- The demo does not hide that its runner is not real, and calls it a sample runner rather than a made-up one.
- The runner wants the Dashboard, the app's showcase, reworked: the placement of its tiles, the view of the speed curve, and tiles rich enough to read at a glance instead of looking poor.
- In the demo the COROS integration must not work, and the Settings options that do not apply to the demo are greyed out.
- Choosing the period of a chart, such as 90 days on the Dashboard, keeps the page where it is instead of jumping to its top.
- The runner wants the run chart of the Run screen brought up to the visual standard of the rest of the app.
- On a phone the runner wants the run chart shown full screen and turned on its side, opened by an Expand button at the right, in the chart's corner rather than over the map, the same as the map's.
- On the Run screen the groups of action buttons must stand apart from the other chips, on a phone and on a wide screen alike.
- The runner asked for a review of the whole mobile version of the app, the placement of its buttons in particular.
- The runner found the names in the bottom menu of the phone not fitting, and wants them to fit.
- The runner chose to raise the budget of JavaScript a route loads when the demo pushed a screen over it.
- The runner wants every chart in the app to offer what the run chart does, being shown on the whole screen and turned on its side on a phone, every expanded chart filling the whole screen, on a desktop too.
- The run's map gets the same enlarge control as the charts, at its right rather than its left.
- The full-screen control is an icon alone and clearly visible: the full-screen icon instead of the Expand text, closed by its reverse icon instead of a Close button, drawn as the Pin to Dashboard icon is, the same on the run chart and the map, with less space between the icons.
- On the run chart, Clear selection becomes an icon of two vertical handles with something between them, as in video editing, wide enough to see, at the top right corner on the line of the metrics, left of the full-screen icon.
- After many changes the runner raised the app's version to 0.2, by hand.
- The runner wants to promote radical.tools with a Powered by radical.tools line on the site and in the app.
- In Settings the runner wants a Screens tab with a Run category to configure which statistics the Run screen shows.
- HR drift is the missing metric of a run, to be comparable on the Compare screen as the run's other statistics are.
- The Screens tab of Settings is split into a page for each screen.
- The runner wants to add new kinds of tag beyond the two built in, each giving a run one value and working everywhere the built-in ones do, the built-in ones kept and renamable.
- The average pace in a run's statistics must agree with the average pace on its chart and in its table.
- The average pace of a selection is computed from the chart, as its mean, so it can never lie off the line drawn.
- The runner wants everything computed from the source files kept in one folder, the manifest included.
- The runner chose to drop the days since the last hard session from the day state, as the analysis has no use for it.
- The runner chose to export the FIT files from COROS into the folder by hand, without a download script.
- The runner wants the widgets of the Dashboard smarter, able to fill the area of their tile instead of leaving it empty.
- The runner wants the tiles of the models on the Dashboard to show a chart of the last weeks under their value.
- The runner had the whole app and the MCP server tested once more, and chose to have every fault found corrected.

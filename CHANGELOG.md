# Changelog

The versions of IsoStride (the app at app.isostride.com and the site at isostride.com). A version is raised by hand: write what changed under **Unreleased**, then run `npm run release -- 0.2`, which sets the version in the package files and moves the notes under it. After the merge to master, the deploy tags the commit `v0.2` and publishes these notes as a GitHub release.

## Unreleased

### Motion
- The analysis of a video no longer fails with *no available backend found* in a browser that had opened the app before Motion came. Nothing has to be cleared.
- In Polish the screen is named *Ruch*: in the menu, ⌘K, the tab of Settings, the messages, on an exported video and on the site. In English it stays Motion.
- What the score of the technique is given by can be set in Settings › Motion: for each metric the range that gets 100 points, what a landing on the heel or a mixed one is worth, and how much each area counts. Empty means the default, which is what it was, so nothing changes until you set something. The words and the advice follow the same ranges.
- An analysis already made keeps its score. *Score the analyses made again* gives all of them the score of the values you set, without looking at the videos again. An analysis scored by your own values says so.
- An agent on the MCP server reads and changes these values too.
- The words beside a metric agree with its points: a value with 100 points has no warning, and one outside its range is not praised as within it.
- When nothing that counts was measured in a video, it has no score. It had 50 points before.
- A value Settings › Motion refuses leaves the one before it, where a piece of it typed on the way could stay. The other values are saved.
- What another tab or an agent set in Settings › Motion is no longer taken back by the next change you make there, and the form of a new analysis stays as you filled it in when something else in the folder changes.
- The list of analyses goes by the day of the recording. Where that is not known, it says that the day is that of the analysis.
- A video you tied to no run says so, and can be tied to the run of its time again.
- Without its video an analysis is moved through with the arrow keys too.
- On a phone the table of the run on your watch scrolls inside its card, not the whole page.
- A run leads to every video of it, not to three only, and to the same videos whose values it holds.
- A run without a video opens with its own metrics after one where you looked only at the video's.
- A metric of a video has the same average on the screen of the run and in Comparisons, and a video begun just after a stop is in its segment.
- Comparisons left open follow a video that is tied to another run in another tab.
- When the disk gets full while an analysis is measured or scored again, the list and the page show the same results, and a video that could not be kept whole leaves nothing behind.
- A slip in the Motion settings file no longer makes the MCP server refuse the other settings.
- The 3D model is gone, with *Turn*, which showed it from any side, and the lengths of the body segments in Settings › Motion, which were only for it. One camera tells too little of the depth: in 64 videos from the side its knee was about 8 cm from the one in the video, in one of ten 13 cm or more. Next to nothing you read came from it: of 99 videos the score is the same in 98, and 1.2 points lower in one, where only the model gave how far ahead of the hips the foot lands. Such a value is now left out.
- The ruler measures in the picture, where it took the 3D model before, so a distance may come out different than in version 0.3.
- From the front and from behind the charts show no angles of the joints any more: only the 3D model gave them. No metric of the run and no score used them.
- In the exported CSV the columns `measurement_method`, `focal_length_px` and `pnp_success_rate` are gone.
- Your analyses and settings open as before. An analysis measured again leaves the 3D model out of its file.
- A video in which the hips and a foot are hidden at once for half a second keeps its cadence: the first frame that showed them again was taken for a landing of both feet, and 200 steps per minute came out as 218. In such a short piece there may now be no cadence at all.
- *From here* and *Up to here* under the charts are off while the frame shown is outside the part you zoomed in on. They took another part than they said.
- An analysis that had 50 points for nothing has no score in the list and the calendar either.
- A value typed in Settings › Motion after the field was emptied, or below zero, leaves the one before when it is refused.

### Several tabs, and an agent beside you
- What you add in one tab stays when you change something in another: gear, workouts and plans, measurements, the tiles of the Dashboard, the choices of Settings › Screens. The same goes for what an agent changed while you had a form open. Before, the last to save wrote back all it had read earlier.
- A workout being built, zones, a load model or gear not saved yet, and the setup, stay as you left them when an agent changes something: the screen is drawn anew once you are done.
- In a tab left open, *Save* on the day of a recording or leaving the name of an analysis with nothing changed takes nothing back, and *Score the analyses made again* goes by the ranges set now.
- While the folder is being imported or computed again, the MCP server waits, and says so when it takes long, where it answered from a part of the runs.
- The Log given to an agent has its weeks whole: the first one had only the days asked for, with their distance given as the week's.

### Plan and workouts
- The weeks of the plan have the whole width of the screen and come first: a week and its total fit on a laptop, and five weeks are seen there at once where one was. The plan is picked in a list over them, and the one running today is opened, at this week.
- The plan and what you did of it are one: each day has its date, each workout gone by its mark (done, short, beyond, missed) and the distance run of the planned, and so has each week. A press on a date opens the plan of that day.
- A plan changed while it is on the calendar says on which days the two differ. *Update the calendar from today* puts the plan there and leaves the days gone by; *Take the calendar's days* does the opposite, for a workout you moved in the Log. Both can be undone.
- *+* on a day lists your library, and one press puts a workout there. *New workout* beside it opens the editor.
- A week can be copied to any other weeks at once, and it says how many workouts it replaces.
- The load and the form are a strip of figures, with the chart under *Show the chart*. The name, weeks and phases of a plan, its sending to COROS and its deleting are in *Details*.
- On a phone the weeks gone by are folded, and the screen no longer scrolls sideways.
- Typing 12 over the 8 weeks of a plan no longer deletes the workouts of weeks 2 to 8 on the way. A plan made shorter asks first when workouts would go with the weeks.
- The ends of a pace range are put in order once you leave it, not while you type: 5:00–5:10 typed over 4:00–4:10 stays 5:00–5:10.
- Settings opened right after a change of the plan always has the part of COROS for workouts and plans. It could be missing, when the plan was being saved at that very moment, until you opened Settings again.

### The Log, settings and runs
- A value of yours whose only entry in the Log is removed is again what it was before that entry. It went on computing the load of every run.
- An entry moved to a day that has one of its kind asks before it takes that one's place.
- The Log left open overnight has the new day as today, and on Monday the new week.
- An evening run is counted in the week and the month you ran it in on the Plan screen, in the gear's window and in exports, also west of Greenwich.
- In the setup, choosing miles after typing a pace converts the pace. 4:00 a kilometre was kept as 4:00 a mile.
- FIT files that lie straight in the folder are read also when it has a `fit/` folder, so recomputing takes no run away.
- A lap chosen on a run is that lap, also a stride of 15 seconds and the last lap of a run paused before it was saved.
- The limits "% faster" for the best efforts in the load model work: any curve passed them, and their own default was refused.
- A bin of 10 set for Comparisons reads 10, not 1.

### Comparisons
- A comparison made by *Compare similar* and saved keeps its segments, so it opens in another tab and on another day. Those saved before without them say so.
- Pinned to the Dashboard, a comparison looks as on its own screen: the same view, series, gathering and values at the same pace. It takes in a run just imported.
- A segment on the Dashboard with no effort yet shows its first ones as they come. The whole Dashboard went down with them.
- A comparison says when a segment of it was deleted or a run of it is gone. It opened as an empty list without a word.
- A condition on the average efficiency of a segment finds its efforts.
- With the resolution *Each month* the last month stays on the chart.

## 0.3 — 2026-12-25

### Motion: your running technique from a video
- A new screen, Motion (Ruch): choose a video of you running, filmed from the side, and see how you run: cadence, contact and flight time, the angles of knee, hip, trunk and foot, where the foot lands, how the pelvis slows down, and an evaluation in words with advice.
- The video plays with the skeleton drawn on it and stops on the moments that matter; measure an angle, a distance or a time by hand, see the strobe picture and the depth map, and export the numbers as CSV.
- An analysis is tied to the run it was filmed on, and its cadence, contact time and the rest stand beside what the watch wrote for that part of the run.
- A video is one more sensor of its run, named *video*: cadence, contact and flight time, oscillation, trunk lean, where the foot lands, shin and knee at landing, braking of the pelvis and the score are metrics of the run at the seconds of the recording, beside the watch's own. The run's chart, segments, Comparisons, zones, exports and the MCP server take them like any other metric.
- A run leads to the videos of it, from the head of its screen, and ⌘K finds an analysed video by its name.
- The Log's calendar shows the analysed videos on the days they were recorded, with their scores, on days without a run too; *Videos* in Settings › Screens › Log hides them.
- Settings has a tab *Motion*: your height, the lengths of your body segments, the camera, how many frames are looked at, how sure the network has to be that it sees a person, and the networks this browser keeps. Kept in the data folder; every new analysis starts from them, and those already made keep their own.
- The day and time of a recording can be changed at the head of its analysis; the time is optional, and that of the file can be taken back.
- The site has a section on it, *Running technique*, in English and Polish.
- Film yourself from the side, the whole body in the picture, at the speed of the run and for a few strides at least. From the front or in slow motion part of it cannot be measured: the score is partial then, or left out, and the screen says why.
- Everything is computed in the browser; the video and its analysis stay in the data folder (`.isostride/motion/`). Nothing is sent anywhere. The neural networks, about 470 MB, are downloaded once, before the first analysis; the depth map's, 50 MB more, only if you ask for it.

### Your AI agent on your data: a local MCP server
- A server for the Model Context Protocol (`apps/mcp`) that an agent on your computer, such as Claude Code or Claude Desktop, starts on your data folder. Its tools do what the app does: search and read runs, import, write in the Log, plan, make segments, compare, build pivots, arrange the Dashboard, change settings. How to connect it: `apps/mcp/README.md`.
- The agent analyses as you do in the app: it reads a guide to segments, comparisons and statistics, sees what the Comparisons and Run screens draw, in numbers, and opens the comparisons and pivots you saved. The bins, series and laps come from the same code as the screens'.
- A change is made at once and can be undone: the files it touched are kept as they were, the last 100 changes.
- The app shows what was changed outside it without a reload, with a notice. Not while you type or have a window open: then once you are done.
- COROS through the server too, with a sign-in of its own kept outside the data folder.
- The logic the app and the server share is one package, `packages/core`.

### This week and today in the Log
- The calendar's current week is a tinted row in a frame, named This week; today's column is filled, its date a pill that says Today.

### A note of a day
- A day of the Log can have a note, e.g. that you were ill: the day's + opens it, the note at the top, and it stands on its day in the calendar (a mark on a phone), on days without a run too. It is kept in the data folder and changes no figure; emptied and saved, it is gone. The switch Measurements in Settings › Screens › Log is Measurements and notes.

### Statistics: a pivot of your training
- A new screen, Statistics (Statystyki), after Comparisons: a pivot table whose rows and columns are each a hierarchy of levels, of time (week, month, year, the month of the year, the weekday) or of the runs (workout type, shoes, watch, heart-rate source, your kinds of tag).
- Its values are a measure by an aggregate: the runs counted, their distance, time, load, heart rate, pace and temperature; a value of the Log, such as the weight or the resting heart rate; the fitness, fatigue, form and ACWR of the load model. Each as a sum, mean, median, min, max, first, last, or the change from the period before (December before January too).
- A filter of dates and of the runs by their dimensions. A group of rows folds, its subtotal on its own row; a group of columns has its subtotal after its members; Overall closes both. Empty periods show, a cell with nothing is a dash, every other row is shaded.
- With a level of time in the rows, the values picked from the table's head are charted over it; the other levels of the rows, or the top level of the columns, are their series (the largest, six in all, stacked for sums).
- Several values on one chart: a head clicked adds its value or takes it off. Values of one unit share a scale (a pace beside the critical pace); any other has its own, the first's ticks on the left, the second's on the right.
- The chart drawn as lines, areas, bars, stacked bars or points, or as a pie: the parts of a sum or a count over the periods shown, the largest five and Other, the whole in its middle. Rows without a period are charted as a pie too (the distance by shoes). The way it is drawn is set with the pivot's other fields, under its pencil (Auto: sums and counts as bars, the rest as lines), and kept in the link.
- The pivot is set in a dialog opened by the pencil on its chip (a new one opens in it at once, by week with no value yet), lives in the link (/statistics; a link of /analysis opens there), and is saved as a pivot under a name and a description; the screen opens with the saved ones and a few suggested to keep with a click. Export as CSV.
- The fitness markers of Fitness › Capacity are values too, week by week from the best efforts of the 90 days up to each: the critical pace and D′, the critical power and W′, VDOT and the predicted 5 km, 10 km, half marathon and marathon; a suggested pivot, Capacity by month, shows them.
- The threshold pace and power the Log leaves to the runs are the model's at each run (the critical speed or power of the 90 days up to it), as the load model takes them; they were empty. The Log's threshold power is named Threshold power here, apart from the critical power.

### Dashboard: widgets that fill their tile
- A widget fills its tile: beside a taller one its charts grow to the tile's foot, and Recent runs lists as many runs as it has room for.
- A new tile, Today: today's training against the plan, set in the tile to show tomorrow too. With room it writes each workout's steps out, shows its description whole and, under the days, the week: the kilometres planned and run, day by day.
- A pivot of Statistics, a saved pivot or a saved comparison can be pinned to the Dashboard.
- A model's tile draws the last half year of its value, for every model that has a history.

### On a phone
- The bar at the bottom names its screens whole: Dashboard, Log, Plan, Statistics, Fitness and More, which opens Workouts, Comparisons and Settings. Eight names did not fit and were cut off.

### Comparisons and their segments, screens named by nouns
- The Compare screen is Comparisons (Porównania), as the side menu names its other screens by nouns (Log, Workouts, Statistics); a button that does something keeps its verb (Compare this run).
- The segments are a tab of it, beside its comparisons, as a comparison is of segments: Segments has left the side menu, and the line of Comparisons there counts the saved comparisons and the segments. The command palette still finds Segments.
- Over time: the Y axis's choice no longer jumps up as the runs are read.
- What it saves is a comparison (Save comparison, Saved comparisons, the Dashboard's tile A saved comparison); what Statistics saves is a pivot (Polish tabela). Both save dialogs have the editor's fields, the full width of the dialog.

### Plan and runs told apart in the Log
- A day gone by takes no new plan: its Plan a workout button is gone, and no workout is dragged or put on it. What was planned for it stays, opens from its tile and can be moved to today or later.
- A planned workout done is one tile with its run: the plan a strip over the run, ✓ in green when done as planned, ▼ or ▲ in amber with the share run when short of it or beyond it. Each day gone by used to show two tiles alike.
- A workout to come is an outline, dashed and unfilled, where a run is a filled tile; one missed is a struck line marked ✕.
- A week's plan stands under the distance run, as a bar of the share run and "of … km planned"; a week with nothing run yet shows its plan alone, as an outline.
- The Log opens with this week in the middle of the calendar, and Today centres it too.
- The weeks at a glance stop at this week: with the plan shown, "this week" was the last week planned, at 0 km.
- The Measurements and Plan switches moved to Settings › Screens › Log, kept in the data folder; the Log's Planner button is gone, the Plan screen being in the side menu.

### Foot pod's reference measured right
- The straight GPS stretches a Stryd is judged on are measured on the GPS's own ellipsoid (the sphere made a line 0.06–0.32 % short, by its way) and allow for a stretch's slight bend, which the GPS smooths (a bend of 0.5 % read the pod 1 % too long). A run's error comes out about 0.4 % lower, so its corrected distance about 0.4 % longer.
- The derived data are computed again (the app offers it).

### Foot pod error by pace
- A Stryd's error is a line in the pace, not one number, and each run now shows it: its source of pace on the run's page opens a chart, and so does *By pace* on its row in the pod's window.
- The chart shows each straight 30 s GPS stretch of the run as recorded (the pod's distance against the GPS at its pace), the run's own line, the model of the runs in the same shoes it was drawn toward, and the line its correction takes, with the error at the run's mean pace and how it changes for each 10 s faster.

### Foot pod by shoes
- A Stryd's error is judged apart for each pair of shoes, from the GPS of their runs; nothing to type. The pod's window shows each pair with its runs, its error now and how much to change the factor set in the watch (a higher factor, a longer distance).
- A factor changed in the watch no longer drags the runs after it toward the ones before: a step of more than 4 % starts a new period, and a run's level is drawn only toward the runs of its period.
- A run's own error and the model's are drawn together at the run's mean pace, so a slope fitted on a few stretches no longer moves it.
- The calibration factor typed at the pod is gone: the watch's own factor shows as a smaller error.

### Laps one by one
- A fourth kind of the run chart, Laps: each metric in a band of its own with a bar a lap, the reps in colour and the rests between them grey (told apart by their speeds), a dashed trend over the reps with how much the metric moved from the first to the last. Of the selection, as the other kinds; a lap pointed at tells its values, a lap clicked is selected.
- Average or End at its top right: a lap's mean, or its end, the last 30 s of movement (the second half of a lap under a minute), where the heart rate of a rep says the most. The selection's statistics have an End column too.
- Over each rest after a rep, how far the heart rate fell in its first minute.
- A whole lap's distance, moving time and pace are the watch's, as in the list of laps (they differed by up to 4 s/km).
- The HR drift of a stretch whose pace varies by more than 15 % (intervals, a warm-up and a tempo) is greyed out with why.

### Fixed
- Switching the foot pod correction in Settings put your zones and load model back to the defaults.
- A planned workout sent to COROS and then moved here is listed among those to send, as the screen says.
- When the network fails in the middle of sending workouts to COROS, those already sent are remembered, not sent a second time.

## 0.2 — 2026-11-27

### Every chart on the whole screen
- Every chart can take the whole screen, as the run chart can: the full-screen icon at the top right of its card (beside Pin) on Performance, Compare (Over time, A/B, Efforts), the Runs screen's weeks and the Dashboard's tiles with a chart. Its charts grow to the width and height of the screen; on a phone the screen turns on its side where the browser can, and the card is made to fit. The reverse icon or Esc closes it.
- One icon everywhere, drawn as Pin is: the run chart's and the map's too (the map's now at its top right).
- Clear selection on the run chart is an icon (two handles with the arrows out to the whole run), at the card's top right beside Pin, on the line of the metrics.

### Demo
- The app can be opened on a demo, from the site (*Try the demo*) or from its first screen: two years of training of a sample runner with a critical pace of about 3:15 /km, generated in your browser (nothing is downloaded or sent) and kept in the browser's own storage. The last months are there in a few seconds, the earlier history is added behind the open app. A bar on every screen says the data are not a real person's; *Use your own data* leaves the demo and removes it (in every tab open on it). Integrations and the choice of another folder are off in it. A tab closed while the demo is being made leaves nothing half made: the next opening finishes it. A browser with too little storage for the two years gets the last months.
- A first import of many runs finds its segments faster: each run's file is read once for all the segments and suggestions, not once for each (a folder of 570 runs read 6000 files).
- Two suggested route segments that start at one point in one direction no longer share an id; a list kept from before is found again once.

### Dashboard and the run screen, redrawn
- The Dashboard's tiles: this week with its days and against the 4-week average, the weekly kilometres as thin columns with their average, the last run with its pace profile, form with its 7-day change and 6 weeks of it, the recent runs as rows with their distance, segments with their efforts; the axes of months no longer crowd. Choosing 90 days in a chart no longer scrolls the page to the top.
- The run chart: each metric in a lane of its own with a gap between them (the bands overlapped), its zones a faint tint and a rail of their colours at the right; their names shown in lanes a quarter of a laptop's chart high.
- *Expand* at the chart's right corner, as on the map, shows the chart on the whole screen; on a phone, turned on its side where the browser can. *Clear selection* stands beside it, so the chart no longer moves down as a part is selected.
- The run's actions (Tags and note, Compare this run, D′ balance, the workout) are a group of their own with icons, apart from the chips that say what the run is.
- On a phone: the buttons of each screen's head in one order (the main one first), the filters of Compare wrapped instead of cut off, a tap on the chart keeps its values when the pointer was left elsewhere.

### Languages
- The app in English and Polish: every screen, message and explanation of the models. At first in your browser's language; change it in Settings › Display or in the setup wizard. Numbers and dates follow the language (5,24 km, 24 lis 2026).
- The site in Polish too, at isostride.com/pl, with EN and PL in its header; a first visit from a browser in Polish opens it.

### On a phone
- Every screen, dialog and step of the setup wizard fits a phone: the wizard's steps, the rule of a new segment, the tables (their secondary columns left out), the map of the models read down the screen.
- The run chart by finger: a drag sideways selects a part, two fingers zoom and move the range, a tap shows the values, two taps on a lap select it; a drag up or down still scrolls the page. The strip of the whole run works by finger as by mouse, and a tap on the small map picks a point of the route.

### Third review: statistics, segments, data, screens
- A/B and trends corrected for pace: the 95 % interval now holds what the correction costs (the difference at one pace from one fit of the group or the day with the pace). With no change at all, a trend over runs whose pace drifted read "change" in 3 series of 10, and two groups apart in pace in 2 of 10. The A/B export names the runs beside the efforts.
- The Efforts table colours a change better or worse only when it is at least the least the eye takes for one (5 s/km of pace, 2.5 bpm) and past the spread that can be measured; the trend per week when its interval leaves zero out.
- Whole curve (Péronnet–Thibault, omni-domain): the runner's own decline is fitted to the all-out bests only (one raced half hour among easy long runs read a marathon of 3:21 as 4:09); the decline taken when no long best settles it follows Riegel's law itself, not its slope at 7 minutes (the marathon read 3.5 % slow).
- Maximum heart rate from the runs: a peak far above every other run is the sensor's only when it was not held for a minute (the one race of a season was set aside). The ranges of critical speed, D′ and the predicted times never go below zero, and no longer claim 95 %. Medians of two values lie between them. Intensity of "12 weeks" is of the last 12 weeks of the calendar. A week's monotony needs 7 days of history. The automatic threshold pace is written as a pace (it read "0:04 /km").
- Routes: a pass up to a turnaround is found (a third were missed), and each lap of a loop of 400 m or less is its own pass. A path longer than 3 km with no junction gives route segments. An easy run on auto-laps with one press of the lap button is no workout.
- Runs recorded smart: their pace, their bests of power and of effort pace and their loads no longer leave out the gaps of 6 and 7 s (an hour at 5:00/km read 2:41/km); a run is taken for one by the share of its gaps, not their median.
- Rules: "another metric" is asked of the fastest stretches too; the start (standing, flying) of reps, routes and profiles too. The fastest stretch of a time is the fastest, not the one that covered most. An effort starting on a sample without a distance has its own distance.
- Import: its progress is written every 50 files; files that are not runs are not read again at every import; an import cut off between its two last writes is finished, not read as a duplicate of itself; a record dated a year off (the watch's clock set mid-run) is left out; a developer field's scale and offset are applied. Two tabs opened after an update rebuild once. COROS: runs synced late are found (the list reaches 30 days back).
- A folder that was moved or whose disk is away is said so, with the choice of a folder (the app stayed on an empty page). A screen that cannot read its data says so, with Try again.
- On a phone's copy: a note saved as the browser is left is no longer taken back by the next save.
- Screens: times never read "4:60"; a number that writes as zero has no minus; zone boundaries take a decimal comma ("9,5; 10,5"); the setup wizard refuses what Settings refuses; saved analyses and tags are saved into the file as it is, so one deleted or noted elsewhere does not come back or vanish; five dialogs keep Tab inside; a run opens from the keyboard; the chart leaves the page its wheel when it cannot zoom, and the browser its shortcuts; axis labels of Performance carry the decimals of their ticks.
- The segments and the summaries are made again once.

### Comparisons, data and privacy, reviewed
- A/B and trends count runs, not single efforts: the reps of one run are one measurement. A verdict needs 4 runs on each side (5 for a trend), and the 95 % interval is Welch's on the runs' means (the bootstrap over efforts was too narrow for so few).
- The pace correction no longer takes away what is compared: in A/B it uses the slope inside the groups (a real +5 bpm read +0.4), in a trend the slope of pace beside time; effort pace is never corrected.
- The noise band of a trend is the spread about its line, not of all its values; the check that two groups take turns in time no longer passes on one stray run; several metrics judged at once say so.
- Segments: "fastest N minutes" lasts N minutes (it was 2 s short); a segment's distance runs to its end (1 km in 4:00 read 4:01 /km); a lap that fits both a time and a distance is read as the other reps of its set; runs recorded smart (a sample every few seconds) keep their segments. The segments are found again once.
- Import: an import cut off before it finished is completed by the next one or as the app opens; a folder built by an older version stays marked for its rebuild; a file of several sports gives its running leg; two tabs on one folder take turns writing.
- Settings › Models: values out of range or against each other are named and not saved (they were replaced by defaults in silence); saving the model no longer takes back the thresholds of the checks. Gear and tags added one after the other no longer overwrite each other.
- A link to a run with an absurd range no longer hangs the tab; the model tiles of the Dashboard follow an import; the D′ balance and map dialogs keep Tab inside and give the focus back.
- CSV exports guard cells a spreadsheet would run as formulas. Both sites answer with a Content-Security-Policy.

### Performance models, reviewed again
- Péronnet–Thibault and the omni-domain model: the decline past 7 (30) minutes is the runner's own only when a best of 30 minutes or more lies within 3 % of the curve with Riegel's decline, or above it. Easy long runs bent the curve down to them (a marathon of 2:55 read as 3:14 to 4:18); they are now taken for easy runs, and the note says whose decline it is. Without such a best the omni-domain model takes Riegel's decline too, not none.
- D′ balance of a run is read against the bests of the 90 days before the run, the run itself left out: a run that goes past them shows under 0 % (with the run in, it ended at exactly 0 %).
- The ranges of the markers leave out each run in turn, not each best: one hard effort leaves a best of every shorter length.
- Fitted response: beside each time constant, the range of those that fit as well (95 %); fitness is taken to last twice as long as fatigue at least. On VDOT, a performance is the VDOT of a day's all-out efforts of 5 minutes or more, on the day they were run, in place of the weekly VDOT of the best of 90 days.
- Weekly load: the first week's ramp no longer holds the load the averages start from; the monotony and strain of a week not over yet are those of the last 7 days (a Monday of 100 and a Tuesday of 90 read a monotony of 19).
- Decoupling is read past the first 10 minutes: a heart rate still rising in the warm-up read as 4 % of drift.
- Intensity: the mark on the bar stands at 90 % low, what 80 % of sessions run easy comes to by time in zone (Seiler & Kjerland 2006). Easy runs of the efficiency factor are those under 82 % of the maximum heart rate, not those of the zones of Settings.
- VO2max from heart rate and the efficiency now are those of the days up to today, not up to the last run.
- rTSS and Power TSS with an automatic threshold say how they stand against scores that take the pace or power of an hour.

### Performance models, reviewed
- rTSS and Power TSS: the automatic threshold is taken only from bests that show all-out short efforts (D′ worth 12 s or more at the critical speed); weeks of easy running keep the last such threshold instead of lowering it to the easy pace.
- Péronnet–Thibault: the decline past 7 minutes is fitted only with bests of 30 minutes or more; without them it is Riegel's 1.06, and the note says so. The anaerobic reserve declines by the authors' constant.
- Fitness, fatigue, form and the acute:chronic ratio start from the mean load of the first 28 days, not from zero; the ratio is computed as Williams et al. 2017.
- A best of a length is a stretch of that whole length (a 30 s best was taken from 28 s). The bests of pace on Performance come from the effort pace where the watch gives it, else leave out downhills.
- Intensity shares by Seiler's zones of the maximum heart rate (under 82 %, 82–87 %, above 87 %), apart from the zones of Settings.
- The fitted Banister model needs 15 performances and is judged by its cross-validated R².
- The automatic maximum heart rate from a 10 s window, a sensor's spike left out; VO2max from heart rate past the warm-up and on the effort pace; Edwards' TRIMP counts nothing under 50 % of the maximum; the current week's markers and monotony up to today.

### Performance models, extended
- How far today's critical speed, D′, critical power, W′ and predicted times may lie: each with its range, by the bests left out one at a time (the jackknife); the checks say whether the bests settle the critical speed and power.
- D′ balance on the Run screen: how much of the reserve above the critical speed (and W′ above the critical power) is left through the run, with its lowest point (Skiba 2015).
- What if on the load: the fitted response of each measure (VO2max from heart rate, VDOT) run over the weeks of the scenario, against resting from today.

### Other
- Release notes of the version shown, from Settings › About and the site's footer.

## 0.1 — 2026-11-24

The first version of IsoStride: an open source tool for analysing the metrics of your runs and modelling your performance, in your browser, with your data on your own disk.

### Your data, local
- Reads the FIT files of a folder you choose (Chrome, Edge or Opera on a desktop, through the File System Access API). Tested on COROS and Garmin files, Garmin smart recording included.
- No server and no account: everything the app computes is kept next to your files in `.isostride/`, as JSON files you can open, copy or delete. Every file records the version of the app that wrote it.
- Imports new files on its own when the folder is opened; Recompute rebuilds everything from the FIT files; the processing runs in a background worker and reuses what is already computed.
- Setup wizard: the runs, your heart rate (resting and maximum), the zones, your gear and the load model, step by step.

### Metrics
- Every numeric field of a file is a metric, the developer fields of watch apps included (COROS Form Power, Stryd, Garmin running dynamics…), on every screen.
- Which way is better for each metric (higher or lower), the app's own for the metrics it knows, set by you for the others.
- Zones for any metric, from green (Z1) to red, with defaults to start from and Fill from max HR.

### Dashboard
- Tiles you choose, order and size: this week, weekly distance, last run, form today, recent runs, a run, a segment's trend, a saved analysis, a model's value, a chart of Performance.
- Pin a run, a segment, an analysis or a model to it from its own screen.

### Runs
- List and calendar of your runs, with search by words, workout type, distance and month.
- Title, workout type, technique cue, shoes worn and a note for each run, from the list or the run's own screen.

### A run
- Up to four metrics on one chart, second by second as the watch recorded them: in bands or overlaid, by time or by distance, smoothed or raw.
- Zoom by wheel, pinch or a dragged selection; laps; the zones of a metric as coloured stripes.
- Statistics of the selection: minimum, average and maximum of each metric, trend, time in zones, pace to heart rate decoupling.
- The route on a map (map tiles optional, off by default), large with the route coloured by any metric.
- Efforts of your segments in the run; Find similar from a selection.

### Segments
- One way to define a segment, as a rule: the whole run, its laps, the fastest stretch of a time or distance, a steady stretch, the main effort, the effort laps of a workout, a route you run often, or a stretch with the same profile; with conditions on pace, heart rate and more, and checks every effort must pass.
- Segments suggested from your runs, to keep or dismiss.

### Compare
- Trends: a metric of a segment over months, with a fitted trend, its noise threshold, the changes of gear and a table of changes.
- A/B: the same segment split by shoes, heart rate sensor, watch, workout type or technique cue, with the difference, its 95% interval and a warning when the comparison is not a fair one.
- Efforts on one chart; pace and power curves with their estimates.
- Saved analyses; CSV export of every segment with its metrics and context.

### Performance
- The models grouped by the evidence they rest on, with an overview map of what rests on what and how far each can be trusted (Reliable, Rough, Not reliable, No data), and Why? for each.
- Load: training load of every run (Banister TRIMP, Edwards TRIMP, rTSS or power TSS, chosen in Settings), fitness, fatigue and form (Banister's impulse-response model), acute:chronic ratio, weekly load, monotony and strain, intensity distribution and time in heart rate zones.
- Capacity: best efforts of 2–20 minutes, critical speed and D′, critical power and W′, race predictions (Riegel) and VDOT (Daniels and Gilbert).
- Aerobic: efficiency factor, aerobic decoupling, VO2max from heart rate and by Uth's ratio.
- Response: the impulse-response model fitted to your own results, on VO2max from heart rate and on VDOT.

### Settings
- Models (the load model, your heart rate, threshold pace and power, the thresholds of the checks), Metrics (zones and which way is better), Gears (shoes and heart rate sensors with their dates of use), Tags, Display (light or dark theme, map background, side menu, how charts draw) and About.
- Gear and tags renamed or deleted in one editor; the segments' rules that name them follow.

### Everywhere
- Command palette (⌘K) to reach any screen, run or action from the keyboard.
- Layout for a phone, light and dark themes, WCAG 2.2 AA accessibility, no layout shift.
- Open source (MIT): the code, its tests and its model of requirements on GitHub.

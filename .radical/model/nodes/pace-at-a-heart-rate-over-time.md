---
id: "a37ea0fb-d539-4778-8100-8f141e5bf889"
type: "requirement"
label: "Pace at a heart rate over time"
action: "show the pace the runner's runs held at a heart rate the runner sets (80–220 bpm; at first the aerobic threshold when measured, else 85 % of the threshold heart rate), read at the end of each month from the first run's and today from the runs of the 90 days before as the planner's estimate reads it, with today's pace, its change against 90 days before and how many runs it rests on; said when the runs are too few or too alike in heart rate"
ears_type: "event-driven"
rationale: "The runner: \"tak ifdz dalej\" to \"Kalibracja tempa także dla progu ... Ekran Fitness może pokazać, jak ta zależność zmienia się w czasie ... miesiąc po miesiącu. To dobra miara postępu tlenowego.\" Model's choices: the heart rate set between 80 and 220 bpm; the same line of speed on heart rate as the Workouts tab's estimate (at least 8 runs over 10 bpm within 60–105 % of the threshold heart rate), over 90 days so a month's point stands on enough runs; the default heart rate at the aerobic threshold, where easy runs sit, else 85 % of the threshold heart rate rounded to 5 bpm, in place of the 150 bpm of the runner's example, which suits one runner only; a view of the Aerobic tab beside Efficiency and Decoupling."
trigger: "the runner opens the Pace at heart rate view of the Fitness screen's Aerobic tab"
---

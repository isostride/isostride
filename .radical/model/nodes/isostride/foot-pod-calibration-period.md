---
id: "81b24e28-b303-4e26-ae6c-b00457e29841"
type: "requirement"
label: "Foot pod calibration period"
action: "start a new calibration period of the pod and watch at that run, and draw the level of each run's error only toward the runs of its own period (the slope toward all the pod's runs with that watch); a single run off the level with the next back on it stays in its period"
ears_type: "event-driven"
rationale: "The runner was shown +1.9 % on the day they changed the calibration to 104: after the factor changed, the run's own GPS said −0.3 % and the runs before the change drew it to +1.9 %. The numbers are the model's choice: 4 %, as the runner's runs of one period lie within ±3.5 % of its level and the two changes found (28 May 2026, 9 Dec 2026) moved it by +5 % and −8 %; the next run confirming the step keeps one odd run (a bad GPS) from starting a period; the slope stays with the whole group as a factor scales the error, not how it goes with the speed."
trigger: "a run of a foot pod judged by its GPS, and the next such run of the pod and watch (if any), both lie more than 4 % off the level of the pod's runs before it, on the same side (the factor changed in the watch, which the FIT file does not say)"
---

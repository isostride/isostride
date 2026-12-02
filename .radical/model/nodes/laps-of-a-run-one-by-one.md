---
id: "0db745ea-3420-4638-99cc-1109dbe4b3b7"
type: "requirement"
label: "Laps of a run one by one"
action: "draw, as the fourth kind of the run chart (\"4 widok\"), each metric shown in a band of its own with a bar for each lap of the selection (of the whole run with none; a lap the selection cuts by its part in it, its bar outlined dashed; the moments the ranges of values keep), the taller bar the better lap; the work laps (the faster group of the run's laps, split where their speeds sorted leave the largest gap; all of them when the fastest is under 15 % faster than the slowest or there are fewer than 3; a lap under 30 s or 100 m never work) in the metric's colour and the others grey; a dashed least-squares line through the work laps with 'Work laps first → last (change %)'; a lap pointed at telling its values, a lap clicked selected as from the list of laps; the kind kept in the link (c=laps)"
ears_type: "event-driven"
rationale: "The runner: \"brakuje mozliwosc porownywania lapow w biegu\" (answered \"ok zrob b\": a fourth kind, not a wider table), \"zrob ten 4 widok\", \"ostatni wykres nie respekture selection\". Model's decisions: the split at the largest gap of speeds, 15 % for laps of one effort, fewer than 3 laps all work, a stub under 30 s or 100 m (a 12 s lap made a warm-up a work lap), bands at least 96 px on a phone; the selection's 10 s windows as in its statistics."
trigger: "the runner chooses Laps, the fourth kind in the column of icons at the left of the run chart"
---

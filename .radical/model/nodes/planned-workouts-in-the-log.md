---
id: "34074068-71b4-44ee-aeff-a1933e678a93"
type: "requirement"
label: "Planned workouts in the Log"
action: "show each planned workout as a tile on its day with its distance and time, the calendar reaching forward to the last; on a day gone by its status against the run of the day nearest in distance (done as planned within 20 % of its distance, or of its time without one; short of the plan; beyond it; missed), a sport without steps past; the week's planned distance and time beside its total; a tile dragged to another day moves the workout, with Alt (⌥) held copies it; a Plan checkbox hides them; a day opened shows each planned workout with its steps, its note, what it comes to and the run it was done with, its state on COROS, Keep in the library and Send to COROS, and Edit opening it in the app's one editor, where its Day moves it and Delete removes it (asked first); Plan a workout adds a new one or one started from a workout of the library"
ears_type: "event-driven"
rationale: "The runner: \"Log + ekran Plan\" (\"Zaplanowane treningi w kalendarzu Logu (przyszłe dni; przeszłe: plan vs wykonanie)\"); then \"tak\" to the model's simplifications: the one editor (ADR \"One way to add, edit and delete\"), no choice of the run by hand, the day's Day field in place of Move and Copy to the day below. Model's choices: the band of 20 %; the longest planned workout taking the longest run of the day, each run once; drag and drop with Alt to copy, as a file manager does; the Day field the way to move one from the keyboard."
trigger: "the runner opens the Log's calendar with workouts planned"
---

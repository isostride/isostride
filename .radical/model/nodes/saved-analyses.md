---
id: "1f3b890f-c7bc-4503-87ca-92e0a78d4900"
type: "requirement"
label: "Saved analyses"
action: "open Analysis empty unless a link names what to show, list the analyses the runner saved on the empty screen as a table (the analysis, its segments and runs, when it was saved; the whole row opening it, Edit at its end), with one line instead when none is saved (one button to add on the screen, the head's, not 2), keep what is shown (its segments and runs, metrics and tab) under a name in the data folder, to open again or save again in place or as a new one, and delete a saved analysis from its editor once confirmed; no Save button while nothing is shown"
ears_type: "event-driven"
rationale: "The runner first asked that Analysis, opening on all runs by default, keep what was shown in this or the previous session, then instead that it open empty with a way to save analyses, and that the list of saved analyses show on the Analysis screen on entry; later that the table get a head as it looked poor, that a click anywhere on a row open it, and that the button to add a segment or run, shown in two places, be one; asked whether to keep them, the runner kept them. Model's choices: kept in user/analyses.json; the name asked in the app's own dialog, offered from the items' names (at most 60 characters); a name used already gets \" (2)\"; the open analysis named in the link (a=…), its button saying Saved or Save changes…; Delete asks first and leaves its segments and runs; the one line saying the head's + Add segment or run starts an analysis."
trigger: "the runner opens Analysis or saves what it shows"
---

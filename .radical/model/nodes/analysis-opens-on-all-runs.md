---
id: "8287b0c4-4d91-4f2b-bf03-7b776f056f32"
type: "requirement"
label: "Analysis opens on all runs"
action: "show all runs as its one item (a block of whole runs with no period or filter, named All runs), and take the screen's whole width"
ears_type: "event-driven"
rationale: "The runner wants Analysis to open on all runs by default and not on some block (before, the first kept block opened), and to fill the whole width of the screen, which it still did not. Model's choices: the item is the rule of whole runs with nothing set, so it can be edited or removed like any other; a link naming a block (def=…) still opens that block."
trigger: "the user opens Analysis with no items in its link"
---

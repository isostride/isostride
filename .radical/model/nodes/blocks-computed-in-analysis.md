---
id: "83816ea6-8c1f-42fc-bc74-944304c249f5"
type: "requirement"
label: "Blocks computed in Analysis"
action: "compute its segments at that moment from the runs, without storing them, carry the rule in the screen's link so that the link reproduces the analysis, and let the user keep the block among their own; keep no separate screen of blocks: the user's kept blocks, the blocks found in the runs and single runs are chosen in the picker of the Analysis screen, and a kept block's segments are stored and refreshed after every import and every change of gear, tags or its definition"
ears_type: "event-driven"
rationale: "The runner's remodelling: blocks make little sense on their own and are computed on the fly from the data in the analysis, after the remark that Ask is really Analysis. The model's proposal, which the runner took: the Blocks screen goes, a light list of kept blocks stays in the picker, and what is computed for a kept block is remembered, so the A/B comparison and the run screen read it without opening the run files. That the rule lives in the link is the model's choice."
trigger: "the user uses a block built from a rule in Analysis"
---

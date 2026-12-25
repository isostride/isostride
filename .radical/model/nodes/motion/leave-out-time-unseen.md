---
id: "ae3ad081-b312-4b6e-a79e-df6e5754e58e"
type: "requirement"
label: "Leave out time unseen"
action: "measure the run before and after on its own and leave that time out of the cadence"
ears_type: "unwanted-behaviour"
rationale: "The model's decision, not the user's words, the 0.5 s included: a runner who leaves the picture and comes back got half the cadence (73 instead of 172 steps per minute in a real video)."
unwanted_condition: "the runner is not seen for more than 0.5 s"
---

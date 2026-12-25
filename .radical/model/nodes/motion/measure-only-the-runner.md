---
id: "c190bb44-b2e8-4e3c-a8f0-a39f90ad4bcd"
type: "requirement"
label: "Measure only the runner"
action: "leave those frames out of the metrics"
ears_type: "unwanted-behaviour"
rationale: "The model's decision, not the user's words: posts far away counted as a runner in two of the test videos."
unwanted_condition: "the networks take something else for the runner while the runner is out of the picture"
---

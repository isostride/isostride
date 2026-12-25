---
id: "92f11cbd-27d4-5cea-862c-7120452999e9"
type: "requirement"
label: "Only the changed setting written"
action: "write only what was changed there, on top of the settings as the folder holds them by then"
ears_type: "event-driven"
rationale: "Found by testing: a tab of Settings left open wrote all it had read, and took back what another tab or the agent had set since. Model's choices: a range counts as one setting, as one end of it alone means another range; of two changes of the same setting the last one stays; what the folder did not take is written with the next change."
trigger: "a setting of Motion is changed on a screen"
---

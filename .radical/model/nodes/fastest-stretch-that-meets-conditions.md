---
id: "909a96f5-edf8-4706-9ed2-f2623dc00f62"
type: "requirement"
label: "Fastest stretch that meets conditions"
action: "take, in each run the rule draws from, the fastest stretch of that length among those that meet the rule's conditions on average and at every moment and start the way it says, or, when every one is asked for, each such stretch that does not overlap a faster one, in the order of the run"
ears_type: "event-driven"
rationale: "The runner's example of a block: the fastest 5 minutes with heart rate above 160, and the earlier wish to see the fastest 10 minutes run since a given month, for which the runner chose the fastest continuous 10-minute stretch searched in every run since then. The model's choices: the conditions are applied while searching, so the answer is the fastest stretch that qualifies and not the fastest stretch checked afterwards; a stretch may start at any second of the run; at most 30 stretches come from one run. On 26 Nov 2026 a review of the whole app, models first, that the runner asked for, found every stretch of a length 2 s short (the fastest 5 minutes lasted 298 s: the 2 s meant for a stretch ending on the last sample of a run were given to every start), and the distance of a segment one sample short of its duration (1 km in 240 s read 996 m, a pace of 4:01 for 4:00); the runner had every finding fixed, one by one. Model's choices: a stretch lasts its whole length, only one ending on the last sample of the run may fall 2 s short; a segment's distance runs to its end, between the last sample inside it and the first after it by the time, not across a pause; the algorithms' version is 9, so the segments are found again."
trigger: "a rule asks for the fastest stretch of a length"
---

---
id: "c9f3296e-38dc-4fe4-ae1e-4d671ad4e988"
type: "requirement"
label: "The end of a lap"
action: "show each lap's end in the Laps view (its bars, values, trend and the values pointed at, named 'at the end'; c=laps~end in the link) and, for a selection, an End column in its statistics beside Min, Avg and Max: a metric's mean over the last 30 s of movement of the stretch, over its second half when it moves under a minute, from the samples second by second, stops (under 0.5 m/s) and the moments the ranges of values leave out not counted, the pace from the mean speed"
ears_type: "event-driven"
rationale: "The runner said that in intervals what matters is not the mean heart rate but that of the interval's last 30 seconds, and asked for both, moved and aligned to the chart's right side, the name End (30 s) changed as it is not always 30 seconds (named End, the seconds in its explanation), and the position kept across a reload (the kind and the switch kept by a reload). Not a metric nor a kind of processing: a statistic of a stretch beside its mean, min and max. Model's decisions: a stop under 0.5 m/s as a 10 s window's, the second half of a stretch moving under a minute."
trigger: "the runner chooses End in the switch Average | End at the top right of the Laps view, or selects a stretch"
---

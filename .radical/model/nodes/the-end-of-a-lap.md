---
id: "c9f3296e-38dc-4fe4-ae1e-4d671ad4e988"
type: "requirement"
label: "The end of a lap"
action: "show each lap's end in the Laps view (its bars, values, trend and the values pointed at, named 'at the end'; c=laps~end in the link) and, for a selection, an End column in its statistics beside Min, Avg and Max: a metric's mean over the last 30 s of movement of the stretch, over its second half when it moves under a minute, from the samples second by second, stops (under 0.5 m/s) and the moments the ranges of values leave out not counted, the pace from the mean speed"
ears_type: "event-driven"
rationale: "The runner: \"w interwalach wazne nie jest srednie tetno tylko tetno z ostatnich 30 sekuned interwalu\", \"dodaj oba\", \"przesun i wyrownaj do prawej strony wykresu\", \"zmien nazwe koniec(30s) bo to czasami nie 30 sekund\" (named End, the seconds in its explanation), \"przy przeladowaniu gubi pozycje\" (the kind and the switch kept by a reload). Not a metric nor a kind of processing: a statistic of a stretch beside its mean, min and max. Model's decisions: a stop under 0.5 m/s as a 10 s window's, the second half of a stretch moving under a minute."
trigger: "the runner chooses End in the switch Average | End at the top right of the Laps view, or selects a stretch"
---

---
id: "f470607c-b50b-4c9e-b53c-bec4c1ef464f"
type: "requirement"
label: "A lap's values from the watch"
action: "take its distance, moving time and average pace from the watch's lap (its distance over its timer time), as the list of laps shows them, in the selection's statistics and in the Laps view; its other metrics from the 10 s windows"
ears_type: "state-driven"
rationale: "The runner asked why the pace on the charts differed from the pace in the laps: the values shown should be the same. The windows' mean speed differed by up to 4 s/km: their 10 s edges off the lap's, the samples' speed against the watch's distance, stops told otherwise."
trigger: "the stretch whose statistics are shown is one whole lap, with no ranges of values"
---

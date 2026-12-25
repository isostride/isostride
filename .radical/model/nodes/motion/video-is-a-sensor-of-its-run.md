---
id: "aff0e40d-b882-5967-96fb-02aa6d98fac8"
type: "requirement"
label: "A video is a sensor of its run"
action: "write what it measured into the samples of that run at the seconds the video shows, as metrics of a sensor named video beside those of the watch, so that the chart, the segments, Comparisons, the zones, the exports and the MCP server take them like any other metric; the values follow the video when it is measured again, tied to another run, given another time or deleted"
ears_type: "event-driven"
rationale: "The runner asked that these data be treated as those of any other sensor, and named the sensor. Model's choices: metrics of their own and not in the place of the watch's, as a camera and a wrist do not agree and both are worth seeing; no value where the second is not known (a day alone, no run), nor for a result no run gives; the score only of a video from the side at the speed of the run, as others are of a part of the technique. Statistics takes totals and means of whole runs, none of the metrics of a moment, so none of the video's either. Found by testing, and decided by the model: only the seconds stopped are left out of a video's values, not those around a stop as for the watch, as each is measured from its own frames; the average of a metric of a video counts its seconds, on the screen of the run as in Comparisons; other tabs are told once the values are written."
trigger: "an analysed video is known to have been recorded at a second of a run"
---

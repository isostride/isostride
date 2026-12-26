---
id: "ae051ad4-bb7e-4998-b355-5cae616ceadd"
type: "requirement"
label: "Lap as the selection"
action: "show the laps as horizontal bars over the chart, each a button as wide as the lap on the chart, and when one is chosen select the lap's stretch and zoom to it, as a stretch dragged on the chart is selected, with its statistics"
ears_type: "event-driven"
rationale: "The runner asked to choose a lap as the selection, the laps shown as buttons, horizontal bars over the chart, a click on one zooming to it as a selection does. The model's choices: the strip follows the chart's x axis (by time or by distance) and its zoom; a bar is named by the lap's number and distance; the lap selected is marked on the strip and in the laps table; a double click on the chart inside a lap and a click on its row in the laps table select it too; the strip replaces the Lap list and the lap labels. Found by testing: a lap of 15 s and the last lap of a run paused before it was saved were selected too wide; the selection is that lap, whatever its length."
trigger: "the runner chooses a lap of the run"
---

---
id: "24eaa0d4-dbf7-4b7c-8229-ad197ea5829e"
type: "requirement"
label: "Run chart expanded"
action: "show the run chart on the whole screen, in full screen where the browser allows and turned on its side on a phone where it can, with the run's name, the range shown and the reverse icon that closes it; close it on that icon or Escape, keep the keyboard inside it while it is open, and give the focus back to the full-screen icon"
ears_type: "event-driven"
rationale: "The runner found the charts poor on a phone and asked for them in a horizontal aspect or on the full screen, then for its button at the right, in the corner of the chart and not over the map, named Expand, as on the map; later, as every chart got the same (requirement \"Every chart on the whole screen\"), its name went from the button to its label for a screen reader and the icon became the full-screen one, closed by its reverse. The model's choices: the icon in a line of its own over the chart, with the chart's summary at the left and Clear selection beside it while a stretch is selected, so the chart does not move as a stretch is selected; where the browser cannot go full screen (an iPhone) the chart covers the page and the runner turns the phone; on a low screen the plot keeps its laps alone."
trigger: "the runner presses the full-screen icon at the top right corner of the run chart"
---

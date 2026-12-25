---
id: "b8bef40a-5e12-4451-b5e3-c5dffc6de4d2"
type: "requirement"
label: "Smoothing that follows the zoom"
action: "draw each line as the rolling mean of its seconds over a span that grows with the range shown, keeping the breaks at stops"
ears_type: "state-driven"
precondition: "the run chart is set to Smooth"
rationale: "The runner asked for a spline to take the noise away, and took the three proposals made; later they asked why the app speaks of 10 s when COROS shows a metric every second, and chose 1 s on the chart. The model's choices: a spline only joins points smoothly, a mean removes the noise; the span is 1/30 of the range shown, from 10 s up to 2 min; Raw draws every second; Smooth is the default and Raw / Smooth sits in the chart menu."
---

---
id: "eff2c210-ee36-48cb-9180-f0233ddf82b9"
type: "requirement"
label: "Chart kinds of a run"
action: "draw the run, or its selection when there is one, over the run (by time or distance), as the distribution of each metric shown (a histogram in its own band, coloured by its zones, with its average and median), or as one metric against another (the first two metrics shown, y the first, the x axis cut in round bins, each bin's mean ± standard deviation, a button to swap the axes), the kind kept in the link (c=dist, c=rel~x~y)"
ears_type: "event-driven"
rationale: "The runner asked for two more kinds of the run chart, the distribution of a metric's values and one metric against another (for example power on the x axis, speed on the y axis), and chose each metric in its own band, the mean and deviation for the relation, and the selection only; then the kinds as icons, vertical, at the left of the charts; the relation taking the two metrics shown, with only a button to swap them; the column near the top but not at its very edge. Model's choices: a bin of fewer than 3 windows left out; Pearson's r in the relation's head; the column 34 px under the chart's top."
trigger: "the runner chooses a kind in the column of icons at the left of the run chart"
---

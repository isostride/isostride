---
id: "eff2c210-ee36-48cb-9180-f0233ddf82b9"
type: "requirement"
label: "Chart kinds of a run"
action: "draw the run, or its selection when there is one, over the run (by time or distance), as the distribution of each metric shown (a histogram in its own band, coloured by its zones, with its average and median), or as one metric against another (the first two metrics shown, y the first, the x axis cut in round bins, each bin's mean ± standard deviation, a button to swap the axes), the kind kept in the link (c=dist, c=rel~x~y)"
ears_type: "event-driven"
rationale: "The runner: \"chce miec mozliwosc 1. distribution .... dystrybucja wartosci metryki ... rozklad? 2. zaleznosc metryki od metryki ... os x - metryka np. power, os y metryka predkosc\" (answered \"Każda w swoim paśmie\", \"srednia i odchylenie ???\", \"Tylko zaznaczenie\"), \"jako ikony\", \"ok wertykalnie\", \"na lewo od wykresow\", \"przy wybranych 2 metryjach wykres x-y automatycznie je wybiersa ... daj tylko mozliowsc swap\", \"ma byc np. u gory ale nie przy samej krawedzi\". Model's choices: a bin of fewer than 3 windows left out; Pearson's r in the relation's head; the column 34 px under the chart's top."
trigger: "the runner chooses a kind in the column of icons at the left of the run chart"
---

---
id: "56760cbc-efdb-4b29-a8d7-8d31e99d6377"
type: "component"
label: "Foot pod check"
technology: "packages/core/footpod, packages/core/pipeline, TypeScript"
---

Judges a foot pod's speed and distance (a Stryd's) in each run against the run's straight GPS stretches, as a function of the speed; takes each run's pod from the gear (by its day, or as set on the run) and judges each pair of shoes apart; fits the model of the pod's runs with the same watch and shoes nearest in time for runs without such stretches; writes again, after an import or a change of the gear, a run's tags or the setting, only the runs whose correction changes (packages/core/pipeline applyFootPods), keeping for each run the line it takes and the model's line; reads a run's straight stretches as recorded, on demand, for the chart of its error against the pace (packages/core/pipeline podStretchesOf).

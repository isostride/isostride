---
id: "c096803c-059b-4a7c-b3d5-4a8fec7df6c1"
type: "requirement"
label: "Denormalized index files"
action: "hold in runs-index.json and block-instances.json every field needed for trends and A/B comparisons (shoes, sensor, tags, day state, the Log's values held on the run's day), so that the analysis screens do not open individual run files"
ears_type: "ubiquitous"
rationale: "Storage rule: denormalization. The Log's values of the run's day were added on 6 Dec 2026 (requirement \"Runs chosen by a value of the Log\"): a rule chooses its runs by them without reading the Log at each run, as it does by the shoes of the day (ADR \"OLAP over flat facts\": slowly changing values resolved into the row when the context is joined)."
---

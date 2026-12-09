---
id: "36038f78-a505-4196-a7a7-9dbac6a637e8"
type: "requirement"
label: "JavaScript within budget"
action: "keep the JavaScript a route loads before it is interactive within 260 KB compressed, loading the rest on demand"
ears_type: "ubiquitous"
rationale: "JavaScript is the costliest byte on a phone: it is downloaded, parsed and run on the main thread, which is what INP measures (web.dev, Performance budgets 101). The budget was 200 KB; with the metrics from the file the shared scripts grew and the runner chose to raise the budget to 220 KB. With the demo the Compare screen came to 220.2 KB and the runner asked for a larger bundle budget; the model's choice: 240 KB, a step of 20 KB as the one before. On 6 Dec 2026, with the registry of dimensions, the run screen at 240.0 KB and Compare at 239.8 KB, the runner asked for a larger budget again; the model's choice: 260 KB, the same step of 20 KB."
---

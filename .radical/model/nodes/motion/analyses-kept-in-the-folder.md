---
id: "7d0e4864-3854-5db3-886a-b5cd0d9692fb"
type: "requirement"
label: "Analyses kept in the folder"
action: "write its results, the skeleton found in each frame, the options, a small picture and a copy of the video into .isostride/motion/<id>/ of the data folder, and show it from there when the folder is opened again"
ears_type: "event-driven"
rationale: "IsoStride keeps all its data in the runner's folder (requirement \"Data stays local\"). The folder beside user/ and derived/ is the model's choice: Recompute everything deletes derived/, and a video cannot be computed again from FIT files. The skeleton is kept so that the metrics can be measured again without the networks."
trigger: "the analysis of a video ends"
---

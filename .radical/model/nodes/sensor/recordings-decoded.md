---
id: "2321a720-e8a5-4e98-b1f7-b27d7518efaa"
type: "requirement"
label: "Recordings decoded"
action: "turn its words into samples in physical units (the time, acceleration on X, Y and Z in g, rotation in °/s) with the module's markers and the FIFO overflows, so that a module lying flat shows about 1 g on its Z axis, write them as CSV, and read both versions of the header"
ears_type: "event-driven"
rationale: "Stage 0. One decoder in TypeScript (the ADR \"Sensor app inside IsoStride\"), checked against files the C core writes."
trigger: "a recording RUN_xxxx.BIN is decoded, in IsoStride or with the decoding script"
---

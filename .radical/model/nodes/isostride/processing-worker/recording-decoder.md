---
id: "1ae14b17-dcfe-4bdb-931a-f6df27a9187b"
type: "component"
label: "Recording Decoder"
technology: "TypeScript"
---

Reads a module's RUN_xxxx.BIN (header v1 and v2) into samples in physical units (time, acceleration in g, rotation in °/s, the module's own markers and FIFO overflows) and writes them as CSV; the same code runs in the Processing Worker and in a Node script (sensor decode). Code in apps/app/lib/sensor/decode.

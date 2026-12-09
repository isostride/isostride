---
id: "f12809dc-96c1-473e-ade8-e84e8d4502a4"
type: "entity"
label: "Recording"
kind: "aggregate-root"
---

One RUN_xxxx.BIN of one module: its header (version, rate, ranges; in v2 the UNIX start time, the role, the serial number and the whole configuration), its FIFO words, its size and CRC32; on the card, and once downloaded in the runner's data folder.

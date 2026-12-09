---
id: "ae184204-c310-427a-a40a-2a9f7874d794"
type: "requirement"
label: "FIFO read without loss"
action: "read the sensor's FIFO on its watermark interrupt, keep the sensor's timestamp every 8 samples and mark every FIFO overflow in the recording, with 0 overflows at 833 Hz while the Bluetooth status is on (at 1666 Hz rare overflows are allowed, each marked in the file)"
ears_type: "state-driven"
precondition: "a module is recording"
precondition_state: "74eb8cec-c2b7-46ed-8ef3-e07251b49407"
rationale: "Stage 0. A gap must never pass unseen: the decoder and the analysis need to know where samples are missing."
---

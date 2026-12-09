---
id: "90bfcd9c-5634-44b9-9efe-29082ad96b1e"
type: "requirement"
label: "Recording file format"
action: "write each recording as a file RUN_xxxx.BIN: a header of 64 B (its version, the rate and the ranges), then words of 7 B (a tag and 6 B of data) as the sensor's FIFO gives them; a file that reaches 128 MB goes on in the next file with no gap in the recording"
ears_type: "ubiquitous"
rationale: "Stage 0. Words straight from the FIFO keep the firmware simple and lose nothing; about 60 MB an hour at 833 Hz. Header version 2 (UNIX start time, role, serial number, whole configuration) comes in stage 4."
---

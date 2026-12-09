---
id: "071b890c-9a49-45aa-b3c6-9760fa62a0b1"
type: "requirement"
label: "At most 10 s lost"
action: "lose at most the last 10 s of the recording, by writing through a 4 kB buffer into a file reserved in advance and syncing it every 10 s"
ears_type: "unwanted-behaviour"
rationale: "Stage 0. A file reserved in advance and synced often survives a battery pulled out or a crash with a readable file."
unwanted_condition: "the power is cut while a module records"
---

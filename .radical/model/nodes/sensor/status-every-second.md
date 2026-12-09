---
id: "9599109b-8d7b-492b-8f50-3cdd1d6a3644"
type: "requirement"
label: "Status every second"
action: "notify the module's status every 1 s: its state, the name of the current file, the recording time, the free space, the battery voltage, the number of FIFO overflows and the error code"
ears_type: "state-driven"
precondition: "the app is connected to a module and subscribed to its Status"
rationale: "Stage 1. The status is what the Sensors screen shows of each module."
---

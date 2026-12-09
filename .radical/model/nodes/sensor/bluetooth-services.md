---
id: "c856d0e7-6862-44a3-ac21-0b68000d4ae3"
type: "requirement"
label: "Bluetooth services"
action: "serve on each module Device Information (0x180A: firmware version, hardware version, serial number), Battery (0x180F: level in %, read and notify) and its own IMU Control service (a 128-bit UUID: Control Point with write and indicate, Status with read and notify at 1 Hz, Config with read and write)"
ears_type: "ubiquitous"
rationale: "Stage 1. The UUID of 128 bits of the own service is the specification's table (IMU Control, its own, \"128-bit\"); its value is the model's choice, fixed in the C core. File Data and Live Data (notify) come in stages 2 and 3, DFU in stage 6, Running Speed and Cadence (0x1814) in stage 5."
---

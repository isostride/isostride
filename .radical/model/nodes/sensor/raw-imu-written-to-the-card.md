---
id: "7850d4b4-2b01-455b-8663-26f9f506bea9"
type: "requirement"
label: "Raw IMU written to the card"
action: "write the IMU's data unchanged to the card (acceleration, rotation, the sensor's timestamp and the module's own markers), sampled at 833 Hz by default, 1666 Hz on a foot and 416 Hz on the pelvis as the module's role and configuration say"
ears_type: "state-driven"
precondition: "a module is recording"
precondition_state: "74eb8cec-c2b7-46ed-8ef3-e07251b49407"
rationale: "Stage 0. The raw data at full rate is what every later analysis and metric is computed from."
---

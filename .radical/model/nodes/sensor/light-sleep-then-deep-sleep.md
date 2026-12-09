---
id: "566762c3-a156-4030-8d54-295e2c939de0"
type: "requirement"
label: "Light sleep, then deep sleep"
action: "advertise every 2 s and accept a connection, and after 24 h without activity switch Bluetooth off and go to deep sleep (nRF52 System OFF), the IMU still watching for motion"
ears_type: "state-driven"
precondition: "a module is in light sleep"
precondition_state: "6b11a415-b088-4586-89ea-9fb7e42cbc83"
rationale: "Stages 0–1. The specification leaves open whether to advertise for 24 h (a quick connection) or go to deep sleep at once (a longer battery); 24 h stands until the current drawn in each state is measured on the prototype."
---

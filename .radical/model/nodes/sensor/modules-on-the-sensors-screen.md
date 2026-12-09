---
id: "da7e760a-5e33-4371-9b3b-f65264ed0665"
type: "requirement"
label: "Modules on the Sensors screen"
action: "list up to 5 modules, each with its role, state, battery and recording time, connect them again when they come back in range, and warn of a battery under 20 %"
ears_type: "event-driven"
rationale: "Stage 1. Over Web Bluetooth in Chrome or Edge (the ADR \"Sensor app inside IsoStride\"); a page cannot scan on its own, hence the device chooser."
trigger: "the runner adds modules on IsoStride's Sensors screen, each picked once in the browser's Bluetooth device chooser"
---

---
id: "3be219d8-ce35-454b-8762-cdcec5e38c0d"
type: "container"
label: "Stride Core"
technology: "C11, no heap; built for the nRF52 and for WebAssembly"
---

The code the module and IsoStride must agree on, written once: the recording file format (header v1/v2, FIFO words), the Control Point and Status codecs, and later the stride metrics, the rule profile's binary form and the rule evaluation. Compiled into the firmware and to WebAssembly for the browser, so a rule replayed in Studio gives the module's result by construction. Tested on the host against shared test vectors. Code in sensor/core.

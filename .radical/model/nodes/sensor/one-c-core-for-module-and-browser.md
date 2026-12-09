---
id: "477d8138-87fc-4ddb-9295-708dcefd91fb"
type: "adr"
label: "One C core for module and browser"
alternatives: "C in the module and TypeScript in the app with shared test vectors (the specification's way, with TypeScript for Python): two codes to keep equal. Rust for both: a second toolchain beside Arduino."
concern: "The module and IsoStride computing the same thing"
consequences: "Studio's replay gives the module's result by construction; what remains to check on the hardware is timing and floating point on the Cortex-M4F (stage 7 compares the module's metrics with the core run on the same recording in the browser). Whether an algorithm is right is checked separately, against reference recordings. The build needs clang with the wasm32 target in CI."
context: "The specification (3.6) requires a rule's result in the module to match the same rule in Studio's simulation, with \"te same algorytmy w C i Pythonie, wspólne dane testowe\". With the app in IsoStride (ADR \"Sensor app inside IsoStride\") the second implementation would be TypeScript; two implementations of the stride metrics and rules drift apart."
date: "2026-12-09"
decision: "We will write the code the module and the browser must agree on once, in C11 without a heap (sensor/core): the recording file format (header v1 and v2, FIFO words), the Control Point and Status codecs, and from stage 7 the stride metrics, the profile's binary form and the rule evaluation. It is compiled into the firmware and, with clang for wasm32 and no runtime, into a WebAssembly module the Processing Worker loads for Studio's replay. It is tested on the host (the same sources built natively) against test vectors kept in the repository, with a JUnit report that radical check reads. The TypeScript Recording Decoder reads the files the core's writer produces in those tests."
status: "proposed"
---

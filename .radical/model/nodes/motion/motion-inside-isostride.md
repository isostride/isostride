---
id: "95af057d-179b-50e1-86c4-5d7c26f50f06"
type: "adr"
label: "Motion inside IsoStride"
alternatives: "Two apps with a shared data folder: each asks for the folder, keeps its own copy of the look, the languages and the networks, and the results meet only through files. Motion as a page of its own framed in IsoStride: two builds and two languages of state on one screen."
concern: "Where a video of a run is measured and its results are kept"
consequences: "One app for the runs and the technique seen on a video. The networks (about 470 MB, 50 MB more for the depth map) are fetched on the first analysis and kept in the browser; they are served by the app's own host, since its policy lets no page reach another one. WebAssembly has to be allowed in that policy ('wasm-unsafe-eval'). A browser keeps a worker's script for a year with the policy it came with, so the address of a worker carries a hash of the policy (?policy=): a changed policy reaches every worker. The videos copied into the data folder make it larger. The app of its own stays as it was, no longer developed."
context: "isoStride Motion measures joint angles, contact, cadence and more from a phone's video, wholly in the browser with ONNX Runtime and WebCodecs, in TypeScript and React as IsoStride is. IsoStride keeps everything in the runner's folder and has no server. The sensor modules are planned as a screen of IsoStride for the same reason."
date: "2026-12-25"
decision: "We will measure videos on a Motion screen of IsoStride. The calculations and their tests move to packages/core/motion; the networks and the video run in a worker of their own (apps/app/workers/motion), loaded on that screen only. An analysis is kept in the data folder under .isostride/motion/<id>/, beside user/ and derived/, because it is neither typed in by the runner nor computed from the FIT files."
status: "accepted"
---

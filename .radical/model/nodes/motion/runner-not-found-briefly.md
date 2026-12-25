---
id: "ae6b5ae6-a2b8-45f4-9869-2c3943c62d51"
type: "scenario"
label: "Runner not found briefly"
given: "a runner at 10, 30 or 60 frames per second, whom the detector does not find for a fifth of each second while it finds somebody else"
then: "the runner is looked for where they have to be, to within 0.15 of their height"
when: "the video is analysed"
---

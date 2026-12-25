---
id: "8d13d05b-46fe-5e09-a276-6c895a9bb5c2"
type: "scenario"
label: "Values at the seconds of the video"
given: "a run of the folder and a video of 4 s analysed, recorded 10 minutes after its start"
when: "the analysis is kept, or the app opens on a folder that has it"
then: "the run has its cadence, contact time, trunk lean and the rest as metrics of the sensor \"video\" at those seconds and at no other, the watch's own values are as they were, and a segment that holds those seconds has them"
---

---
id: "611646c7-dc5e-4a79-b24d-e2ebce2e5627"
type: "requirement"
label: "Warn about sparse frames"
action: "the system shall warn that the cadence is unreliable"
ears_type: "unwanted-behaviour"
rationale: "Measured on the same poses, every frame against every 3rd frame of 30 fps videos: 186 against 67 spm and 172 against 139 spm. The main cause, a smoothing window fixed at 11 frames, is gone, but with 10 frames per second a short run still came out 7 % off (186 against 200 spm). A step at 180 spm lasts a third of a second, so below 12 frames per second it gets fewer than 4 frames."
unwanted_condition: "the frame step leaves too few frames per second to find every step"
---

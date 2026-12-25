---
id: "055520aa-c0f3-5a89-bcf5-4d830818c9e5"
type: "fitness-fn"
label: "Motion stays on this computer"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests read the code of the Motion screen, its worker and its calculations: one place fetches, only the networks, from the app's own host and with nothing sent.

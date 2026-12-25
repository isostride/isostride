---
id: "aebd37a1-86a5-5a50-900d-7db1c98dc42b"
type: "scenario"
label: "Own range gets the points"
given: "a range of a metric other than the default, or an area that counts otherwise"
when: "a run is evaluated"
then: "a value within it gets 100 points and is not blamed, beyond it the points fall as beyond the default one, the texts name the range that was set, and an area that counts 0 is in neither the score nor the advice"
---

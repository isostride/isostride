---
id: "88f576d0-28f0-4f9d-8001-fa18f013ba63"
type: "scenario"
label: "Rule conditions on the Log's values"
given: "a rule of whole runs with the condition body weight to 71 kg, and runs whose rows carry the Log's value of their day: one at 70.5 kg, one at 72 kg, one with no weight"
then: "the run at 70.5 kg is taken, the one at 72 kg and the one without a weight are not; the run at 52 bpm is not taken; a rule with body weight 70–72 kg and threshold pace to 4:00 reads \"Runs · Body weight that day 70–72 kg · Threshold pace that day to 4:00 min/km\" and comes back whole from its link"
when: "the rule's filter of runs is tested on each, then with the conditions body weight 70–72 kg and resting heart rate to 50 on a run at 71 kg with the resting heart rate 52"
---

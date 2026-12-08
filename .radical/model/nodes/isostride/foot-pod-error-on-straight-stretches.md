---
id: "e8f4a267-89f0-4ee0-ad1c-6a1ea6a519c3"
type: "scenario"
label: "Foot pod error on straight stretches"
given: "a run with a Stryd's metrics, 20 minutes on a straight GPS line, its pod's distance 6 % too long at 3.5 m/s and 9 % at 2.5 m/s"
then: "it is judged by the GPS on at least 30 stretches, its error 6 % at 3.5 m/s and 9 % at 2.5 m/s within 0.5 point; a run of the same pod that turns every 10 s has no straight stretch; a run without a Stryd's metrics is not judged"
when: "it is judged"
---

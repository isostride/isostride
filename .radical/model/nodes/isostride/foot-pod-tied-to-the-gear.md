---
id: "641b5aed-6635-4c5c-84c5-162c3fb87373"
type: "scenario"
label: "Foot pod tied to the gear"
given: "two Stryds in the gear, one until June 2026 and one after, a run of the first 8 % too long, a run of the second 2 % too long and a treadmill run of the second without GPS"
then: "each run is judged by its own pod, the treadmill run by the model of the second pod's runs at 2 %; with the factor the first pod's run takes 100 / 95 − 1 at every speed with the 8 % the GPS gives kept beside it; each pod with its watch is summed apart; a run's file is written again only for another pod, basis, none or an error moved by more than 0.2 point; a Stryd added is offered the first and last day of the runs holding its metrics"
when: "the runs are judged by the gear, and a calibration factor of 95 is set on the first"
---

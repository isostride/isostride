---
id: "1816d998-5225-4744-b25c-3d99e28a52d0"
type: "requirement"
label: "Foot pod error from the model"
action: "take its error, as a function of the speed, from the runs of the same foot pod and watch in the same shoes nearest in time (up to 20, each with at least 10 stretches, none whose speed came from the GPS), and mark it as from the model; a run with stretches of its own drawn toward that model in proportion to their number"
ears_type: "event-driven"
rationale: "The runner's answer, a model of the other runs, to what to do with runs whose GPS is no reference: corrected as the runs of the same watch and time, at the same pace, marked as from the model; of the same foot pod too, as the pod is a piece of gear (the runner wants it tied to the gear), and in the same shoes (the Stryd is calibrated for each pair of shoes, each its own). The numbers are the model's decision (ADR \"Foot pod judged by straight GPS stretches\"): 10 stretches as for a run judged by the GPS, the 20 runs nearest in time follow a recalibration within weeks rather than averaging a watch's whole history."
trigger: "a run of a foot pod has fewer than 10 straight GPS stretches (a treadmill, a tunnel, a city, no GPS)"
---

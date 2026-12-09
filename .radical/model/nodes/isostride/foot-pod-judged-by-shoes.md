---
id: "d5edc792-0637-4848-89ad-8279057a3af6"
type: "requirement"
label: "Foot pod judged by shoes"
action: "draw the level of its error only toward the runs of the same pod and watch in the same shoes (none: the runs with no shoes), with no factor typed by the runner; and show at the pod each pair of shoes with each watch: its runs, its error now (the median of its last 10 runs judged by the GPS or the model since the last change of its level) and how much to change the factor set in the watch for those shoes, 1 / (1 + error) − 1, a higher factor a longer distance (more than 104 when the pod is too short at 104)"
ears_type: "event-driven"
rationale: "The runner said the Stryd is calibrated per pair of shoes, each with its own factor, asked for the runs to be told apart only by the shoes and the error computed from the GPS, so that a better calibration in the watch simply makes the error smaller, and not to type the current calibration: the shoes divide the runs, the GPS gives the error, nothing is typed. The direction of the factor from the runner's note that it should be more than 104 (the pod 0.8 % too short at 104). The model's choices: the change of the factor as 1 / (1 + error) − 1, the factor scaling the pod's distance; the last 10 runs of the period for the error now; the slope from all the pod's runs with the watch."
trigger: "a run of a foot pod is judged (its shoes those set on the run, otherwise those of the gear in use on its day)"
---

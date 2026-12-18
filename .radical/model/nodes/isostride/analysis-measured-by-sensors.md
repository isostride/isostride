---
id: "234ead2c-2f37-417c-975d-349b1167808c"
type: "requirement"
label: "Analysis measured by sensors"
action: "measure by sensors of the repository the security findings, the quality findings and how much of the code was analysed, and judge them by the conditions of fitness functions in the model"
ears_type: "event-driven"
rationale: "The runner asked for fitness functions and sensors with the static analysis. Model's choices: one script with three sensors (.radical/sensors), named by the Measure of each fitness function; the share of the code analysed is measured too, as an analysis that reads nothing finds nothing; an analysis that did not run measures nothing, which fails the check rather than passing for no findings."
trigger: "the static analysis of a change ends"
---

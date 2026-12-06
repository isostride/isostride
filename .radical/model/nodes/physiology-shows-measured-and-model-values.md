---
id: "50b18f87-79cf-4172-8949-fc7204602c44"
type: "scenario"
label: "Physiology shows measured and model values"
given: "a folder of six runs with no measurement, then the maximum heart rate 190 and the resting heart rate 59 added in the Log on one day"
then: "Heart rate shows the resting and the maximum heart rate as measured since that day, and the lactate thresholds from the model (165 and 156 bpm, 87 % and 82 % of the maximum, Seiler), with a chart of the heart rates over time; Thresholds shows no measured value, the model's values marked \"from the model\" and a chart of the lactate thresholds; Body shows VO2max from heart rate as the model's 28-day median, its line dashed"
when: "the runner opens Fitness › Physiology, then its Thresholds and Body views"
---

---
id: "2608a7b3-6601-4b84-8987-cace8a69d9db"
type: "scenario"
label: "Dimensions from one registry"
given: "a run started on Monday 5 October 2026 at 18:30 local time, at 12 °C, with the form −8 that morning, in Shoes A"
then: "Monday or Wednesday, 17–20 h, from 10 °C with the form −10 to 0 take the run, Saturday or Sunday, to 9 h and the form from 0 do not, a dimension the version does not know is not checked; the name reads \"Runs · Alpha · Monday · Wednesday · since 2026-03-01 · Start hour 6–9 h · Form that morning from 0\" and the link gives the rule back whole; the shoes are kept in their own field, the weekday in `by`, and clearing both gives the empty filter back; the key is [0, 0, 0, \"Shoes A\", 0, 0, 0] as before the registry; the form calls for detection, the shoes do not; a rule saved with the Log's values as a list is read into `by`"
when: "rules choose runs by the weekday, the start hour, the temperature and the form; a rule by the shoes Alpha, Monday and Wednesday, since 1 March 2026, the start hour 6–9 and the form from 0 is named and put in a link; predicates are set and cleared through the registry; the detection's key of a saved rule by the shoes is computed; and a kept rule by the form meets a change of the form, then of the shoes"
---

---
id: "890ea849-39bc-49fb-b914-94447a39d173"
type: "scenario"
label: "Pivot hierarchies computed"
given: "facts of runs in months, with shoes and workout types, weighings and a change across a year"
then: "each cell and every subtotal and total is aggregated from its facts; the columns go members first, then the group's subtotal, the total last; empty periods are there; a weighing splits by time only; the change of January is against December"
when: "they are pivoted by months × shoes, workout type within month, shoes › workout type in the columns, year › month and the weekdays, with a filter"
---

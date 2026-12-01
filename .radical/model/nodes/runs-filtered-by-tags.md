---
id: "d299c03e-93ba-4fb6-91f9-3cef71171b58"
type: "scenario"
label: "Runs filtered by tags"
given: "runs tagged with workout types and a kind of the runner's own"
then: "only the runs carrying every tag asked are found; the filter is kept in the link as tag=<kind>:<value>, a link's type= of before read as a workout type"
when: "the runner filters the Runs by one tag or by two of different kinds"
---

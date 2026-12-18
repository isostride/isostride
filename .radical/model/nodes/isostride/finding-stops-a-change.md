---
id: "dffb8c3f-cd63-475d-98bc-1c5aba131a26"
type: "scenario"
label: "Finding stops a change"
given: "CI/CD analyses every push and pull request with CodeQL"
then: "the verdict of the change fails, naming the fitness function, and passes on an analysis of both languages without findings"
when: "the analysis of a change leaves a security finding, or leaves no report at all"
---

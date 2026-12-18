---
id: "80054bb5-c031-4763-ae3f-aa1779a261e2"
type: "scenario"
label: "Findings measured apart"
given: "a CodeQL report with one finding of a security rule and one of a quality rule, which did not read one code file in git"
then: "the security findings are 1, the quality findings 1 and the code files missed 1, each finding told with its rule and place, and in the pipeline's public log the security finding by its number only"
when: "the sensors measure it"
---

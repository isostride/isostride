---
id: "40e0ccaf-0c4c-416c-becc-bdcf3770e408"
type: "scenario"
label: "Views kept with an analysis"
given: "an analysis's link with no views, one asking Relation while its views are Over time and Distribution, and one of views=rel,dist"
then: "no views means all three; views=rel,dist means Distribution and Relation; Over time and Distribution set on a link showing Relation keep views=time,dist and show Over time; all three set leave views out of the link"
when: "its views are read and set"
---

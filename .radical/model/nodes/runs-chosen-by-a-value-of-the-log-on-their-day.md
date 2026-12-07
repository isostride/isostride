---
id: "43fb0674-4458-4e4b-a329-3c1734eec4dd"
type: "scenario"
label: "Runs chosen by a value of the Log on their day"
given: "six runs of 2, 2, 4, 6, 7 and 9 November, and the body weight entered in the Log: 72 kg on 2 November, 70 kg on 6 November"
then: "the count reads 3 efforts in 3 runs (the runs of 6, 7 and 9 November), the step of conditions says \"Body weight\", the name reads \"Runs · Body weight that day to 71 kg\", and the saved segment's row on Segments counts 3 efforts"
when: "a new segment of whole runs gets the condition \"Body weight\" to 71 kg, from the group \"The Log, on the day of the run\" of \"+ Add a condition\", and is saved"
---

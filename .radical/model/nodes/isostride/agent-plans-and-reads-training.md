---
id: "b1876cc6-7dea-400e-895e-4dc85cac0fce"
type: "scenario"
label: "Agent plans and reads training"
given: "an agent connected to the server on the demo folder"
then: "every tool says what it does to the data and describes its fields as Claude's API takes them, a field it does not know is refused; the tools that read leave the runner's files as they were; each change is in the folder as the app writes it"
when: "it lists the tools, calls each that reads, plans, moves, copies and edits a workout with its pace asked from 4:00 to 4:10 per km, writes a training plan, makes a segment, tags runs, changes gear, saves a comparison and a pivot, and copies FIT files in"
---

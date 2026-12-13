---
id: "2c788b8c-4524-4fe8-99aa-125624eb0345"
type: "scenario"
label: "Agent's change taken back"
given: "an agent connected to the server on the demo folder"
then: "the change is made at once and listed; undone, the runner's files are as they were; the undo undone, the change stands again; the failed change leaves the files as they were"
when: "it makes a change and undoes it, then undoes the undo; and a change fails half-way"
---

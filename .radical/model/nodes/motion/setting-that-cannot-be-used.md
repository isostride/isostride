---
id: "423d258c-b3fd-52a7-b907-e60dee54d9aa"
type: "scenario"
label: "Setting that cannot be used"
given: "a height or a certainty out of its limits, typed in Settings, also after its field was emptied, or found in the file, or a file that cannot be read at all"
when: "it would be saved or read"
then: "it is not saved, the one before it stays and the tab says so, or it is taken as not set, the other settings staying; a change the agent makes to other settings is not refused for it"
---

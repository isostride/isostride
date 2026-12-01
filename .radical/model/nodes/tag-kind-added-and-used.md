---
id: "f10a2591-7090-43e4-ad4f-d140c9f38b16"
type: "scenario"
label: "Tag kind added and used"
given: "the tag dictionary with the two built-in kinds"
then: "the run carries the value under the kind's id, a rule filters its runs by it and follows its renaming, A/B splits by it under the runner's name; a built-in kind takes a name of the runner's and its own again when emptied, and is never deleted; the kind deleted goes from the runs too"
when: "the runner adds a kind, gives it values, tags a run with one, renames a value and the kind, and deletes it"
---

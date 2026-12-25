---
id: "a595cce7-4f18-56a1-902e-9c3b6c4d0c98"
type: "scenario"
label: "Score value that cannot be used"
given: "a value out of its limits, a range that ends before it starts, or no area that counts"
when: "it is typed, sent by an agent, or read from the file"
then: "it is told with its limits and not written, nor is a piece of it typed on the way; the value before it stays and the others are saved; what a file holds of it is left out, a range with both its ends"
---

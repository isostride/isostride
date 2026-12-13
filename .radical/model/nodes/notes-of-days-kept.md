---
id: "408de9f5-2065-4093-b3c9-f30b3d272a8f"
type: "scenario"
label: "Notes of days kept"
given: "a data folder without notes"
then: "each day holds its latest text without the space around it, the other day's kept, the days in their order; the emptied one is gone from the file; an entry that is no day, no text or empty is left out, and a text over 1,000 characters cut to them"
when: "notes are written on 13 and 1 December 2026, the first written anew, the second emptied; and a file with entries that do not read is opened"
---

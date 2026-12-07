---
id: "09e4abf7-2042-4294-b7a3-9ed51dbbfb1f"
type: "scenario"
label: "A rule by a value of the Log follows the Log"
given: "runs of 25 and 27 May and of 9 November, and a kept segment of whole runs at 71 kg or less, with no weight in the Log: it has no effort"
then: "detection runs again (the refresh reports \"detected\") and the segment's one effort is the run of 9 November; a refresh with the Log unchanged only rejoins the context"
when: "the Log gets 72 kg from 1 May and 70 kg from 1 July, and the context is refreshed"
---

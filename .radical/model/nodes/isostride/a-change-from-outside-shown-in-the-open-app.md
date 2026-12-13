---
id: "4a1607a0-b771-48c7-b03d-ff993ef2d079"
type: "scenario"
label: "A change from outside shown in the open app"
given: "the app open on the Log's calendar"
then: "the notes show on their days with a notice and without a reload; while the window is open nothing moves, and once it is closed both the runner's note and the one from outside are there"
when: "another program writes notes of two days and marks the folder as changed; then again while the runner is writing a note in a day's window"
---

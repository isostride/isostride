---
id: "f4f7dfa7-d6a5-4063-8265-93200870c99e"
type: "scenario"
label: "Time trial in a file of its own"
given: "a runner whose usual pace is 6:00/km, a 25-minute time trial at 4:00/km recorded as a file of its own, and a cool-down file that starts at 8:00/km and goes on at 5:50/km"
then: "the time trial holds one instance of 10 minutes at 4:00/km, and the cool-down none"
when: "the effort block \"10-minute effort\" detects its instances"
---

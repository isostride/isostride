---
id: "9af120e9-594a-5fac-a901-35a5cef5f960"
type: "scenario"
label: "Runs read while they are written"
given: "another program has written a part of the runs"
when: "the agent asks for the runs"
then: "it gets them all once they are written, or is told that they are being written when that takes long"
---

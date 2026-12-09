---
id: "c3ef1f19-ead4-4db6-891e-0a6f61329b5d"
type: "requirement"
label: "End of a recording"
action: "close the recording's file and go to standby when the app is connected, else to light sleep; a recording with under 20 s of motion is deleted"
ears_type: "event-driven"
rationale: "Stage 0. A module left on the table must not fill the card; the cut-off at 3.45 V in the firmware comes before the cell's own protection (PCM)."
trigger: "a recording has had 120 s without motion, or gets STOP_REC, or the battery falls under 3.45 V"
---

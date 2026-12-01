---
id: "c5aab98f-fbf2-4d7d-aef4-26cfe48439fd"
type: "scenario"
label: "A bin of a beat and a watt"
given: "heart rate zones of 114, 133, 152 and 171 bpm, pace zones 30 s apart, cadence without zones"
then: "2.5 bpm, 5 s and 1 spm (an eighth of the zones' median width or of the axis's least range, made round); a width set in Settings wins over the zones; with nothing set, Settings' default is 1 for heart rate and for power"
when: "the width of a bin of Auto is taken, with nothing and with a width set in Settings"
---

---
id: "13e77e10-4544-4a68-bbe0-c53d87cd3b43"
type: "scenario"
label: "A value holds from its day"
given: "settings with a resting heart rate of 60, a maximum of 185 and heart rate zones, and a log of entries: the resting heart rate 58 on 1 Dec 2025 and 52 on 1 Jun 2026, zones on 1 Mar 2026, a VO2max, the LTHR 170 on 1 Mar and 174 on 1 Jun with heart rate zones as 85/90/95/100 % of it"
then: "before the first entry the first holds (58 on 1 Dec 2025, the VO2max and LTHR of March already in January), from 1 Jun the later (52; zones 148, 157, 165, 174 following the LTHR), the settings' current values are the latest entries'; a run's TRIMP and zones are those of its day; entries that do not read (a day that is none, an unknown kind, a value outside its range, zones of cadence, a VO2max left to the runs) are left out; the defaults make no entry; a rule of shares is kept as one entry on the first run's day"
when: "the values of a day are read, a run of each day is computed, the file is written and read back, an entry is added, replaced or removed, the wizard's or Settings' save gives a value a day it applies from"
---

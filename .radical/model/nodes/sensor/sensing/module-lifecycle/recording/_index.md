---
id: "74eb8cec-c2b7-46ed-8ef3-e07251b49407"
type: "state"
label: "Recording"
do: "FIFO to the card, sync every 10 s, LED flash every 5 s"
entry: "open a preallocated RUN_xxxx.BIN, LED 3× green"
exit: "close the file (deleted with under 20 s of motion), LED 2× blue"
kind: "normal"
---

Writes the IMU to the card; advertises or stays connected, status at 1 Hz, live preview optional. Writing to the card comes before Bluetooth.

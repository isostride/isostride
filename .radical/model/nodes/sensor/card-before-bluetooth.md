---
id: "1d7029a7-d422-429c-8116-b7d4166d05e2"
type: "requirement"
label: "Card before Bluetooth"
action: "keep writing to the card without a break and give way on the Bluetooth side, dropping live preview packets first when the Bluetooth buffer overflows"
ears_type: "unwanted-behaviour"
rationale: "Stages 0–3. BLE and the card share one processor; the recording is what cannot be repeated."
unwanted_condition: "a Bluetooth operation (a connection, the status, a command, live preview) competes with writing a recording to the card"
---

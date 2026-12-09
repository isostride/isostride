---
id: "b30c512f-aa5c-473f-8c19-a7e20878b55e"
type: "requirement"
label: "Control Point commands"
action: "carry it out and answer by indicate with the code and a status; in stage 1 START_REC (0x01), STOP_REC (0x02), SET_CONFIG / GET_CONFIG (0x21), IDENTIFY (0x40: the LED blinking for 5 s) and SLEEP / REBOOT (0x41)"
ears_type: "event-driven"
rationale: "Stage 1. LIST_FILES, GET_FILE, CANCEL and DELETE_FILE come in stage 2, LIVE_START and LIVE_STOP in stage 3, SET_TIME in stage 4. The codec is in the C core, shared with the app's tests."
trigger: "the app writes a command to a module's Control Point (1 byte of code, then its parameters, little-endian)"
---

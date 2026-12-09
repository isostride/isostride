---
id: "4a505b0a-85aa-48d7-88dc-748a60da8680"
type: "requirement"
label: "Module set up from the app"
action: "write the change to the module with SET_CONFIG and show the configuration GET_CONFIG reads back, or send IDENTIFY so that the module's LED blinks for 5 s"
ears_type: "event-driven"
rationale: "Stage 1. Identifying tells which of the modules on the table is which before they are strapped on."
trigger: "the runner changes a module's role or configuration on the Sensors screen, or asks to identify it"
---

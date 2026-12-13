---
id: "85750236-a39b-4299-9553-dbdbe678347e"
type: "requirement"
label: "One logic for app and server"
action: "reach the data on the disk, compute and change it by the same code in the app and in the MCP server, kept in one shared part"
ears_type: "ubiquitous"
rationale: "Two implementations would give two numbers. Checked by the dependency check: the server and the app import the logic only from packages/core, through each part's index."
---

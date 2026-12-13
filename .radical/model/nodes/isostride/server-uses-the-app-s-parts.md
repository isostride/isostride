---
id: "a9c85f73-c63d-44ee-b3a9-51f03767dbf2"
type: "scenario"
label: "Server uses the app's parts"
given: "the parts of packages/core, the app and the MCP server, each with the parts it may use declared"
then: "there is no violation: the server and the app take the logic from packages/core through each part's index; a change of the settings, the gear or the tags made by the shared edits keeps the runner's other values, such as their zones when the foot pods' correction is switched"
when: "the dependency check reads the imports of all of them"
---

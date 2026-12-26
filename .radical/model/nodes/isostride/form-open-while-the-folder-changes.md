---
id: "5d4d4cd7-5f2e-5d74-8b37-2bbd3b70870d"
type: "scenario"
label: "Form open while the folder changes"
given: "a form open with changes not saved: a workout, zones or an entry of the Log"
when: "the MCP server changes the folder, and the form is saved after it"
then: "the form stays as the runner left it, and the folder has both changes"
---

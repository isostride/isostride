---
id: "5fad2aa9-ad1b-459b-96b6-21c643322217"
type: "requirement"
label: "Agent's change undone"
action: "make the change at once, keep the previous version of each file it touches, and offer an undo that puts it back; mark the tools that delete or replace as destructive"
ears_type: "event-driven"
rationale: "The last 100 changes kept, and an undo refused without force when the file changed again since, are the model's choices. An import, a recompute and what was sent to COROS are not undone (ADR \"Agent's changes at once, with undo\")."
trigger: "a tool of the MCP server changes what the runner entered, deleting or replacing included"
---

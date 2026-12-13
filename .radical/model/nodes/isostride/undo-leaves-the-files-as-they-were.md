---
id: "1ba2a2b4-3460-4e09-be4a-716ce7fae39b"
type: "fitness-fn"
label: "Undo leaves the files as they were"
cadence: "triggered"
characteristic: "reliability"
combine: "all"
invocation: "automated"
metrics: |
  mcp.undo.files_differing == 0
  mcp.undo.changes_undone >= 20
scope: "holistic"
trigger: "pull-request"
---

Every change the integration tests of the MCP server make (tests/integration/mcp.test.ts: notes, measurements, gear, tags, segments, the plan, what is saved, the Dashboard) is undone by the server's own undo, and the files the runner entered are then as they were, byte for byte (ADR "Agent's changes at once, with undo"). The count of the changes undone guards against a run that checks none.

---
id: "2a815e0a-4681-4286-b7aa-368851908c12"
type: "adr"
label: "Agent's changes at once, with undo"
alternatives: "Each change confirmed by a second call: safer against a careless agent, twice the calls, and an agent confirms by itself. Reading only: safe, not what the runner asked for. A copy of the whole folder before each session: large, and takes back more than the one change."
consequences: "The runner is not asked twice, by the agent's program and by the server, and a mistake costs one undo. Not undone: an import and a recompute (nothing the runner entered changes) and what was sent to COROS, whose tools cannot remove a workout: the server tells the agent to have the runner's word first."
context: "An agent changes the runner's own entries: notes, measurements, gear, segments, the plan. It may misread what was asked, and the folder has no history."
date: "2026-12-13"
decision: "A tool makes its change at once. Before it, the server keeps each file of .isostride/user the change touches as it was, in .isostride/changes (the last 100 changes); list_changes shows them and undo takes one back, an undo included. A change that fails leaves the files as they were. A file changed again since is put back only when asked for by force. The tools that may delete or replace are marked destructive in the protocol, so the agent's program may ask the runner first; a field a tool does not know is refused."
status: "accepted"
---

---
id: "efe0ff39-e718-461a-8c2d-de14225f4a71"
type: "need"
label: "Data worked on by an agent"
kind: "stakeholder-note"
source: "The runner's requests in the chat of 13 Dec 2026, summed up by the model."
---

The runner works with an AI agent on their computer, such as Claude. They need the agent to read and change their training data as they do it in the app, without a second implementation of the logic that could give other numbers.

- The runner wants a local MCP server they connect to from Claude or another agent.
- The server must use the same code to reach the data on the disk as the app, so the whole layer of logic moves to a shared part.
- The server must give tools for everything the runner can do in the app.
- The runner wants a guide for the agent, so that it understands what segments, comparisons and statistics are.
- The agent must be able to analyse the data the same way the runner does in the app.
- The runner chose to run it from the repository for themselves first, and to make it a package later.
- The runner chose COROS in the server too, as the last stage: a sign-in of its own, its token kept on the computer outside the data folder.
- The runner chose that changes which delete or replace are made at once, with an undo: the previous version of the file is kept, and such tools are marked as destructive.

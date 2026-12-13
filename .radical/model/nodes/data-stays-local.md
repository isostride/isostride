---
id: "505e6fba-5b0d-4595-8792-d8e0cf2751c0"
type: "requirement"
label: "Data stays local"
action: "run entirely in the browser and keep all its data in the chosen folder, without any server or database, so that the data never leaves the computer; the one exception is the map background, which, when the runner switches it on, requests OpenStreetMap tiles of the area shown"
ears_type: "ubiquitous"
rationale: "Single runner working on their own files, locally on their own computer. The map background is the author's exception (19 Nov 2026: 'Online tiles (OpenStreetMap)'): the tile server learns the area of a route shown, nothing else, and only once the runner has switched it on. The local MCP server (requirement \"Agent works on the data folder\") is a program of its own, apart from the app: it runs only when the runner connects their agent to it, and what the agent reads goes to the agent's model, as apps/mcp/README.md says."
---

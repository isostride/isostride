---
id: "d34b8db9-1eb6-4d1a-897a-d57c0049c6ce"
type: "requirement"
label: "Agent works on the data folder"
action: "give the agent tools for everything the runner can do in the app with the data in the folder: import and recompute, search and read runs, write in the Log, read fitness and the models, build statistics, make and compare segments, plan, save comparisons and pivots, arrange the Dashboard, and change the settings, the gear and the tags; while the runs are being written, wait for them all, and say so when it takes long"
ears_type: "optional"
feature: "the runner connects an AI agent on their computer to the MCP server"
rationale: "What is kept in the browser and not in the folder (theme, language, map, layout of the screens) is left out: no file holds it. The fields of every tool are described in the JSON Schema that Claude's API takes (2020-12): on 13 Dec 2026 it left out five tools whose pairs were described in an older form. The set of tools and a demo folder to try them on are the model's choice. Found by testing: during a recompute the server answered from a part of the runs as if they were all, and the first week of the Log had only the days asked for, with their distance given as the week's. The model's choices: it waits up to 20 s and then says that the runs are being written; the Log is given in whole weeks, whatever day it is asked from."
---

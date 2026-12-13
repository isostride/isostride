---
id: "73112477-9e31-41e7-b4dd-91c14755c98a"
type: "container"
label: "MCP Server"
technology: "Node.js 22+, TypeScript, Model Context Protocol over stdio, Zod; one file built with esbuild"
---

A local server an AI agent on the runner's computer starts on their data folder (apps/mcp): tools that read runs, the Log, fitness, statistics, segments, the plan, what is saved and the settings, and change them, by the parts of packages/core the app uses. Keeps the previous version of each file a change touches for the undo, takes turns with the app in writing what is computed, tells it of each change, and reaches COROS with a sign-in of its own. Optional: the app needs none of it.

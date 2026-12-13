# IsoStride MCP server

Lets an AI agent on your computer (Claude Code, Claude Desktop or any other client of the [Model Context Protocol](https://modelcontextprotocol.io)) read and change your IsoStride data folder: ask about your runs, record a measurement, plan a week, compare two pairs of shoes. It runs the same code as the app, so the numbers are the same, and what it changes shows in the app at once, also while the app is open.

It runs on your computer, started by your agent. It has no account and no server of its own. **What the agent reads goes to the agent's model**, under the terms of whoever runs it: your heart rates, your notes and where you run (segment names and places) included. Connect only an agent you would show these to.

## Set up

You need Node 22 or newer and this repository (a package on npm comes later).

```sh
npm ci
npm run build:mcp
```

This makes one file, `apps/mcp/dist/isostride-mcp.mjs`. Run `npm run build:mcp` again after each `git pull`.

**Claude Code:**

```sh
claude mcp add isostride -- node /path/to/isostride/apps/mcp/dist/isostride-mcp.mjs --folder "/path/to/your/IsoStride folder"
```

Add `--scope user` after `add` to have it in every project.

**Claude Desktop** (Settings, Developer, Edit Config) and most other clients:

```json
{
  "mcpServers": {
    "isostride": {
      "command": "node",
      "args": ["/path/to/isostride/apps/mcp/dist/isostride-mcp.mjs", "--folder", "/path/to/your/IsoStride folder"]
    }
  }
}
```

The folder is the one you picked in the app: it holds your FIT files and `.isostride`. It can be given as `ISOSTRIDE_FOLDER` too. To try the server without your data, pass `--demo` in place of `--folder`: a made-up runner with two years of training, kept in `~/.cache/isostride-demo`. Its first start takes some 15 seconds.

## What it can do

| | |
|---|---|
| The guide | how to analyse: the concepts, which tool answers which question, the pitfalls, what the models suppose |
| The data | overview, import of FIT files, recompute, changes made and undo |
| Runs | search, a run with its laps and kilometres, second by second, tags; laps compared, distributions, one metric against another, the moments at given values |
| The Log | notes of days, measurements |
| Fitness | load, form, the models, the pace curve, what if |
| Statistics | any pivot, its fields |
| Segments | make, change, delete, suggestions, similar stretches, over time, A against B |
| Comparisons | what the Comparisons screen draws, in numbers: over time, as a distribution, one metric against another, split by shoes, temperature, weight or a tag; a saved one opened by its id |
| The plan | workouts, the calendar, training plans |
| Saved | comparisons, pivots, the Dashboard |
| Settings | zones, models, thresholds, gear, kinds of tag |
| COROS | runs and plan brought in, workouts sent |

What the app keeps in the browser and not in the folder stays the app's alone: the theme, the language, the map and how each screen is laid out.

## Changes and undo

A change is made at once. The files it touched are kept as they were in `.isostride/changes` (the last 100), and the agent can list them and take any of them back: "undo what you just did". Not undone: an import, a recompute, and what was sent to COROS.

Your agent asks you before it calls a tool, unless you told it not to. The tools that may delete or replace something are marked as such for it.

The app and the server take turns writing what they compute. When one is importing, the other waits.

## COROS

Ask the agent to connect COROS: it gives you an address to open on this computer, and you sign in on COROS's own page. This sign-in is apart from the one in the app. It is kept in `~/.config/isostride/coros.json` (`%APPDATA%\isostride` on Windows), readable by you alone, never in the data folder, and no tool shows it. Asking the agent to disconnect COROS removes it.

COROS's tools cannot move or remove a workout on its calendar: do that in the COROS app.

## When something is wrong

- **"Not a folder"**: the path in `--folder` is not there. Quote a path with spaces.
- **"computed by a newer version of IsoStride"**: the app is newer than the server: `git pull`, `npm ci`, `npm run build:mcp`.
- **The agent shows no tools**: run the command by hand with `--version`. It prints the version when Node and the file are right.

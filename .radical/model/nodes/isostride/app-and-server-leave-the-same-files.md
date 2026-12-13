---
id: "589cba09-23b6-4548-b3bb-9cd8b4edfbb0"
type: "fitness-fn"
label: "App and server leave the same files"
cadence: "triggered"
characteristic: "maintainability"
combine: "all"
invocation: "automated"
metrics: |
  core.app_and_server.files_differing == 0
  deps.violations_total == 0
scope: "holistic"
trigger: "pull-request"
---

The same FIT files and the same entries, imported by the shared logic over the browser's folder, as the app has it, and over the disk, as the MCP server has it, leave the same files, byte for byte, the random data stamp aside (ADR "Logic shared by the app and the MCP server"). Measured by the integration test "The same files come of the browser's folder and of the disk"; the dependency check finds no import of the logic around its parts.

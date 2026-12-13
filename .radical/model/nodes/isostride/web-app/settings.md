---
id: "49354ed3-2ed2-4462-b304-0688c5ddb16c"
type: "component"
label: "Settings"
technology: "packages/core/settings (both threads)"
---

The runner's settings kept in user/settings.json of the data folder: the zones of each metric (their boundaries, sorted from the easiest zone), the zone of a value, the performance model's values, and the Log of measurements (packages/core/settings/measurements): each value held from its entry's day until the next, resolved for any day (valuesOn, valuesAtOf for the loads), zones as boundaries or as shares of a measurement, the current values kept those of the latest entries when the file is read.

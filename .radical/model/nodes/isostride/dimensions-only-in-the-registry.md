---
id: "e5e80927-7825-432b-a809-e9c4f6710867"
type: "fitness-fn"
label: "Dimensions only in the registry"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
metrics: "dimensions.outside_registry == 0"
scope: "atomic"
trigger: "pull-request"
---

The dimensions a rule chooses its runs by are read and written through one registry (packages/core/blocks/dimensions): a filter's predicate reached by its key anywhere else in the app's code (`runs.by.workoutType`, `by['shoes']`, a literal `by: { workoutType: { in: … } }`) is a dimension kept outside the registry, so a new dimension would again touch several files. The architecture test reads every .ts and .tsx file of app, components, lib and workers, the registry left out, and counts the lines that do it.

Threshold: 0 lines reaching a dimension outside the registry

Tool: tests/unit/architecture.test.ts (Dimensions from one registry)

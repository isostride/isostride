---
id: "e6a5afbb-9945-4524-9a7e-6aa34d59ea8e"
type: "requirement"
label: "A/B comparison"
action: "show the difference between the groups, its uncertainty interval (bootstrap) and a verdict against the noise threshold"
ears_type: "event-driven"
rationale: "F12; scenario 3 (shoes). Since 1 Dec 2026 no screen shows it: Compare shows a split by a field as series side by side, without a verdict (the runner chose no verdict, and A/B as a split in the distribution); the computation stays in packages/core/compare with its tests."
trigger: "an A/B comparison of an item's instances split by a context field into two sets is computed (packages/core/compare, computeAb)"
---

---
id: "9edfb755-0233-4c81-9036-9db7ebbf181a"
type: "fitness-fn"
label: "No CodeQL quality findings"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "codeql-quality"
metrics: "codeql.quality.findings == 0"
scope: "atomic"
trigger: "pull-request"
---

The sensor codeql-quality (.radical/sensors/codeql.mjs) counts the other findings of CodeQL, those of rules without a security severity: unused names, conditions that are always true, code nothing reaches.

Threshold: 0 findings of quality rules

Tool: GitHub CodeQL, security-and-quality rules

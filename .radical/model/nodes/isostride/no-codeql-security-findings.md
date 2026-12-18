---
id: "9938b90c-d871-440d-a49e-a49067ba6d76"
type: "fitness-fn"
label: "No CodeQL security findings"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "codeql-security"
metrics: "codeql.security.findings == 0"
scope: "atomic"
trigger: "pull-request"
---

The sensor codeql-security (.radical/sensors/codeql.mjs) counts the findings of CodeQL's rules that have a security severity, whatever it is, in the SARIF files the analysis of the change left. In the public log of the pipeline only their number is said; where they are is in the Security tab.

Threshold: 0 findings of security rules

Tool: GitHub CodeQL, security-and-quality rules

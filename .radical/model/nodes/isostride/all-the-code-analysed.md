---
id: "5799b229-b303-47ec-b468-99ff81319f57"
type: "fitness-fn"
label: "All the code analysed"
cadence: "triggered"
characteristic: "security"
combine: "all"
invocation: "automated"
measure: "codeql-scope"
metrics: |
  codeql.languages == 2
  codeql.files.missed == 0
  codeql.rules.excluded <= 1
scope: "atomic"
trigger: "pull-request"
---

An analysis that reads nothing finds nothing. The sensor codeql-scope (.radical/sensors/codeql.mjs) counts the languages analysed (JavaScript with TypeScript, and GitHub's workflows), the JavaScript and TypeScript files in git that CodeQL did not read, and the rules .github/codeql/config.yml leaves out: one more left out is a decision, and changes this number.

Threshold: both languages analysed, 0 code files missed, at most 1 rule left out

Tool: GitHub CodeQL's SARIF files, git ls-files

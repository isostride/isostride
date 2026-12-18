---
id: "2cbb90e2-25bb-42fe-a1ca-c7481555bacf"
type: "adr"
label: "Static analysis with CodeQL"
alternatives: |
  1. More ESLint rules (typescript-eslint, security plugins): faster and on the computer at once, but each looks at one file and follows no data from a source to where it does harm; they can be added beside it.
  2. CodeQL's default setup, switched on in the repository's settings: no file to keep, but its result cannot be read by the verdict and its settings are in no commit.
  3. SonarCloud: a dashboard and a gate on new code, at the cost of another service that reads the repository.
  4. A baseline of known findings that may only shrink: needed for thousands of findings, not for 79.
concern: "code-quality-gate"
consequences: |
  • A flaw CodeQL knows does not reach master, and one it learns later is found within a week.
  • A false alarm stops a change until the code is written so that CodeQL follows it, or the rule is left out with its reason; the fitness function on the scope then has to be changed too.
  • Without the CodeQL CLI (over 1 GB) the findings are known only from the pipeline; npm run check then judges by the pipeline's last measurement.
  • The check depends on one more service of GitHub: when CodeQL cannot run, nothing is merged.
context: "The code is public and grows with every change. The types are strict and the parts' boundaries are checked, but ESLint looked only at what browsers support: an unused variable, an unsafe regular expression or an unsafe step of a workflow was left to the reader. The forces: the analysis must be free for a public repository, finish while the other jobs of the check run, show a security flaw to the maintainers before anyone else, and be judged where every other measured property is, by radical check against the model."
date: "2026-12-18"
decision: "GitHub's CodeQL with its security-and-quality rules analyses the JavaScript and TypeScript code and the workflows (.github/workflows/codeql.yml, .github/codeql/config.yml), called by CI/CD on every push and pull request and run by itself on master each week. Its findings go to the repository's Security tab, and its SARIF files through the private bucket to the verdict, where the sensors codeql-security, codeql-quality and codeql-scope (.radical/sensors) measure them for the fitness functions. No finding is allowed and there is no baseline: the 79 of the first run (9 of security rules, 70 unused names) were put right before the check was switched on. A rule is left out only in the configuration, with its reason; one is: js/http-to-file-access, as writing the runs COROS sends into the runner's folder is what the app does. npm run codeql runs the same analysis on a computer with the CodeQL CLI."
status: "accepted"
---

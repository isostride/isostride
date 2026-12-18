---
id: "1463757f-13cf-44bf-97f3-5221a82319e5"
type: "requirement"
label: "Static analysis of every change"
action: "analyse all the code in git with GitHub's CodeQL, its security and its quality rules, and fail the check of the change on any finding"
ears_type: "event-driven"
rationale: "The runner asked for the static analysis GitHub has, with fitness functions and sensors. Model's choices: CodeQL is what is meant by it (free for a public repository, its findings in the Security tab that only maintainers see); the security-and-quality rules on the JavaScript and TypeScript code and on the workflows; no finding allowed and no baseline, as the 79 found at first were few enough to be put right; a run of its own each week, as CodeQL learns new rules and code nobody touched may break one."
trigger: "a pull request is opened or updated, or a commit is pushed to master"
---

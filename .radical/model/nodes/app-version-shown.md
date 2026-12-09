---
id: "2bdfee86-5b8d-4650-a0b1-f547bf6df2f4"
type: "requirement"
label: "App version shown"
action: "show the app's version, 0.1 at first, with the commit it was built from: to the right of the name beside the logo in the sidebar; in the splash the logo opens when pressed (the mark, the name, what the app is, that the data never leave the computer, the version with its commit and build date, a link to the release notes of that version, and Close; no About button; Esc or a press beside it closes it); in Settings, About (with the build date and a link to the release notes of that version); in the site's footer (with a link to the release notes of that version); and in every JSON file it writes to .isostride/"
ears_type: "ubiquitous"
rationale: "The runner asked to add versioning to the app, 0.1 for now, then chose where it shows: the Display tab of Settings, the data folder, the site's footer and the sidebar under the logo. The model's choices: the version is that of package.json, shown without a patch of 0 (0.1.0 as 0.1); each file written gets a field app with the version and commit. Of the link, which led to CHANGELOG.md on GitHub, the runner asked whether it should not lead to the release notes; the model's choice: the GitHub release the deploy makes for the version (its tag, v0.1), all the releases for a build without a version. Then: a press on the logo to show a popup with the logo, a short note on the app and its version, a splash; no About button, as it hardly makes sense; the version beside the logo shown to its right, not under it."
---

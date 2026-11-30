---
id: "063a771e-2d84-49e2-8c92-d15fc52a2bce"
type: "requirement"
label: "Unsupported browser message"
action: "show a message that the browser is not supported and not start the application"
ears_type: "unwanted-behaviour"
rationale: "Folder access (showDirectoryPicker) works only in Chrome, Edge and Opera; the user chose a clear message over a degraded mode. Since the runner's \"czy da sie jakos zrobic aby aplikacja dzialala pod safari?\" (\"ok ... tak\"), a browser without folder access but with a private storage keeps the runs there (requirement \"Library in the browser\"): only one with neither gets the message."
unwanted_condition: "the application is opened in a browser that can neither open a folder of the disk (no File System Access API) nor keep files in its private storage (a private window of Safari, say)"
---

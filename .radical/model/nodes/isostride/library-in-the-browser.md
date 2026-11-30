---
id: "f6ef7c4c-0820-42e5-a24b-71d2f152c907"
type: "adr"
label: "Library in the browser"
alternatives: "The data in OPFS everywhere, the folder as an export: against ADR \"Folder via File System Access\" (the runner's data visible and theirs) where a folder can be opened. A native wrapper (Tauri, Capacitor): a store, a build per system. Waiting for Safari's showDirectoryPicker: WebKit has announced none."
consequences: "Safari, Firefox and the iPhone run the app, the demo too (which never ran in Safari before: the handle could not reach the worker). Their data live in the browser only, not in a folder the runner can open, and leave with the site's data or when the browser clears storage by itself; the FIT files picked stay where they were and can be added again; the app's own files (.isostride/) are not in a folder there, so the runner's settings and tags go with the browser. Where the data are is said on every screen (requirement \"Where the data are said\"). New runs are added by hand (or fetched from COROS); there is no folder to watch. A private window of Safari keeps no storage: the copy fails and the reason is shown."
context: "ADR \"Folder via File System Access\" supports only Chrome, Edge and Opera: Safari, Firefox and every browser of an iPhone have no showDirectoryPicker, and got a not-supported message. The runner asked: \"czy da sie jakos zrobic aby aplikacja dzialala pod safari?\". Those browsers do have the private storage (OPFS) in which the demo already lives, and can read files or a whole folder the runner picks (a file input, webkitdirectory), read only."
date: "2026-11-30"
decision: "We will, where the browser cannot open a folder of the disk but keeps a private storage, copy the FIT files the runner picks (files, or a whole folder) into a folder of that storage, \"IsoStride library\", and open the app on it as on any folder; the browser is asked to keep it (navigator.storage.persist). Browsers that can open a folder keep doing so. A folder of the browser's storage reaches the Processing Worker by its name, which the worker opens itself: Safari cannot clone such a handle into a worker (DataCloneError)."
status: "accepted"
---

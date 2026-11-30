---
id: "043dfb4b-7f2f-463b-8d50-4a35fa4d2c5e"
type: "requirement"
label: "Library in the browser"
action: "copy the FIT files into a folder of the browser's private storage, a file of the same name and size kept once, open the app on it and import them as from a data folder; open the app on it again at each later opening without asking; let more files be added from the Data tab and the setup; say why when the browser refuses to keep them"
ears_type: "event-driven"
rationale: "The runner asked: \"czy da sie jakos zrobic aby aplikacja dzialala pod safari?\" and, offered a library in the browser, answered \"ok ... tak\"; Safari then refused the demo with \"DataCloneError: The object can not be cloned.\" and, fixed, \"teraz dziala\". Model's choices: the folder \"IsoStride library\" in OPFS with the FIT files in its fit/; two buttons, \"Add a folder of FIT files…\" and \"Add FIT files…\"; a file of the same name but another size kept beside it as \"name (2).fit\"; navigator.storage.persist asked; the browser's own words shown under the message when it refuses (a private window keeps no storage); browsers with showDirectoryPicker keep the folder of the disk."
trigger: "the runner picks FIT files, or a folder of them, in a browser that cannot open a folder of the disk but keeps a private storage (Safari, Firefox, an iPhone)"
---

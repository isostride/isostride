---
id: "724ab40e-55d7-4a54-b7cf-c39258e6d971"
type: "scenario"
label: "Safari keeps runs in the browser"
given: "Safari (WebKit), which cannot open a folder of the disk, with a private storage"
then: "where the data will be is said before the copy; the setup imports the run and says it is kept in Safari on this device only; the side menu says \"Your data · In Safari · on this device only\" and leads to the Data tab, which says it again and has no Change folder; the same file is kept once; the app opens again on the library without asking"
when: "the runner adds a FIT file on the Welcome screen, skips the setup, adds the same file again and opens the app again"
---

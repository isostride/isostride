---
id: "54218d0e-72a6-4879-9c70-02e7be91fa5b"
type: "fitness-fn"
label: "Runs kept in the browser"
cadence: "triggered"
characteristic: "compatibility"
combine: "all"
invocation: "automated"
metrics: |
  e2e.library.runs_imported{browser=webkit} == 1
  e2e.library.place_said{browser=webkit} == 1
scope: "holistic"
trigger: "pull-request"
---

Opened in Safari (no showDirectoryPicker, a private storage), a FIT file the runner adds is copied into the browser and imported, and every screen says the data are in Safari on this device only. Measured in Playwright's WebKit, in a context kept on the disk (its private storage is given to no other); Firefox takes the same code path, and Playwright's Firefox build does not start on the development machine.

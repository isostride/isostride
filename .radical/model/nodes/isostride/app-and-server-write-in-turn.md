---
id: "f985e185-c344-4824-959b-ad8cc2c33a32"
type: "scenario"
label: "App and server write in turn"
given: "the app and the server on one folder"
then: "the second job starts when the first ends; the failed one lets go of the folder; the lock left behind gives way when its time runs out, and at once to the app itself"
when: "both start a job that writes what is computed; a job fails; a page is closed in the middle of one"
---

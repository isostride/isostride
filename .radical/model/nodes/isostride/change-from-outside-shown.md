---
id: "b903f42a-a33a-4230-9017-ada3c5470d24"
type: "requirement"
label: "Change from outside shown"
action: "show the data as they are now, with a notice and without a reload, once the runner is not typing, has no window open and no form with changes not saved, and lose neither that change nor the runner's"
ears_type: "complex"
precondition: "the app is open on the folder"
rationale: "The model's choice, so that the server can give what the runner can do in the app while the app stays open: the app looks every 2 s while in sight. What the two compute is written by one of them at a time. Found by testing: a screen wrote back the whole list it had read when it was opened, so gear, workouts, measurements or tiles added meanwhile in another tab or by the agent were lost, and a workout or zones not saved went when the screen was drawn anew. The model's choices: what the runner added, changed or removed is written on the file as it is by then; of one entry changed on both sides the last saved holds; a form not saved puts off the drawing anew, and the notice with it."
trigger: "the MCP server or another tab of the app changes the folder"
---

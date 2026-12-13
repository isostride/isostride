---
id: "06c5a766-9105-4fb8-9c04-c3bd765b8ef0"
type: "scenario"
label: "Note of a day written"
given: "a folder with runs, the Log open on its calendar, a day without a note"
then: "Save note shows only once the text is changed; the note stands on its day in the calendar, no measurement made of it; opened from there its field is focused; the text closed without saving is kept, in user/day-notes.json too; emptied, the note is gone from the day"
when: "the runner opens the day with its +, writes \"Ill, a cold\" and saves it; opens it again from the note, adds a fever and closes the dialog with Esc without saving; then empties the note and saves"
---

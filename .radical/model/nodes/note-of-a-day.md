---
id: "824ffd1e-f329-4aa6-9f25-7ba1b0795ee6"
type: "requirement"
label: "Note of a day"
action: "offer the day's note at the top of its dialog, above its measurements: one text a day, up to 1,000 characters, its field growing with the text, Save note beside its name once the text is changed (⌘ or Ctrl with Enter saves too), a text not saved yet saved when the dialog closes, an emptied one removing the note, a save that fails said; keep the notes in user/day-notes.json, of their day alone: no value held until the next one, no load recomputed; show the note on its day in the calendar, under the runs, as words beside a thin rule and not as a tile, up to four lines and the whole of it when pointed at, on a phone as its mark alone, a click opening the day with the note focused; the calendar going back to the first note, and the Measurements and notes switch of Settings › Screens › Log hiding the notes with the measurements"
ears_type: "event-driven"
rationale: "The runner wanted to write on a day that they were ill, as they could add a weight to it; then, seeing the note as a grey tile among the runs, wanted its look worked on. Model's choices: one note a day in words, with no list of kinds (ill, travelling); a file of its own, as a note is no measurement; saved on closing, as typed words should not be lost; 1,000 characters; four lines in the calendar; the violet rule; the runs' search left to the runs."
trigger: "the runner opens a day of the Log's calendar, a day gone by or today, with a run or without one"
---

---
id: "99702808-1201-40fd-b748-2e02652c4ce5"
type: "need"
label: "Analysis as OLAP"
kind: "stakeholder-note"
source: "The runner, in the chat of 6 Dec 2026, verbatim, in order; the model's questions and proposals marked Q, the runner's answers A."
---

The runner's words, verbatim, in order (questions and proposals of the model marked Q, the runner's answers A), 6 Dec 2026, after the Fitness screen.

A: "czy moge pornwac a i b w zaleznosci od wagi ?"
Q: Not directly today: the sides of A/B are segments or runs, and a rule's filter of runs knows dates, title, workout type, cue, own tags, shoes, heart rate source, device and laps, not the weight. The model proposed a condition of the rule's filter, "wartość z Dziennika w dniu biegu": not only the weight but every measurement (weight 70–72 kg, resting heart rate ≤ 50, threshold pace…), read from the values that held on the run's day; the alternative, a switch "podziel po wadze" in A/B, as less general.
A: "dodaj filtr"
A: (the runner quoted the proposal back) "Co proponuję dobudować: w filtrze biegów definicji warunek „wartość z Dziennika w dniu biegu", nie tylko waga, lecz każdy pomiar: waga 70–72 kg, tętno spoczynkowe ≤ 50, próg tempa itd"
Q: The filter built: the Log's values of the run's day joined to the run in the index, a condition each in the editor's "+ Add a condition", "that day" in the rule's name. The runner looked at it on their own data:
A: "nie ma tej grupy"
Q: The index of a folder written before the change lacked the values, so the editor offered none; the model made the app join them again when it opens, and the editor offer the kinds the Log holds.
A: "pomysl - a gdyby tak potrktowac dane jako struktura olap ? measures i dimensions ... co by to ozbaczalo na strukture danych?"
Q: The model answered that the files already form a flattened star (the index and the instances as facts with the context written in, gear, tags and the Log as dimensions, the Log and gear by date as slowly changing dimensions, the metric catalogue as the measures), and that naming it would mean: a registry of dimensions instead of a field per dimension (the filter, the editor's options, the detection cache key and the rule's name read from it), A/B as a segment split by a dimension, an aggregation class on every measure, hierarchies of time, route and layout; the files unchanged.
A: "ok pokaz jestetr wymiarow"
Q: The model showed the registry as code: a dimension with its key, name, kind (members, range, text), the run's value from the index, the members offered, the unit and the context field whose change can change it; the filter as a map by dimension key; the four places that would read it.
A: "ok uwazasz ze star schema bedzie lepsza?"
Q: The model answered no as a physical layout (joins in the browser, values "on the day" joined by time, the detection cache keys), yes as the model already in place; the one place a star would help being the copy of the run's and day's context in every instance.
A: "olap czy star schema?"
Q: The model answered that they are not alternatives: a star is how data is laid out, OLAP is how it is asked; for IsoStride OLAP as the model of analysis (catalogue of measures with their aggregation, registry of dimensions with hierarchies; slice, dice, drill, roll-up), no star as the layout of files.
A: "ok ... stworz model olap ...."

---
id: "05f9f3c1-e668-46eb-8e4b-92bddc5f4e89"
type: "need"
label: "Foot pod accuracy"
kind: "stakeholder-note"
source: "The runner, in the chat of 7 Dec 2026, verbatim, in order; the model's questions marked Q, the runner's answers A."
---

The runner's words, verbatim, in order (questions asked by the model marked Q, the runner's answers A), 7 Dec 2026.

A: "straszna inforamacje ... okazuje sie ze stryd zawyza a z niego mam predkosc, dystans i inne metryki .... chce abys oprcowal algorytm ktory ocenia dokladnosc stryda w kontkesicie kazdego biegu i daje mozliwosc w settings aby przeliczac wszystkie metryki wzgledem pooprawnych danych"

The model compared the runner's 134 FIT files: the watch's distance (from the Stryd) against the GPS path in 30 s stretches. On the PACE 3 alone (GPS) +0.8 %; on the PACE 3 with the Stryd +2 to +5 %; on the PACE 4 with the Stryd +6.4 % at 4:00–4:30/km, +7.4 % at 5:00–5:30, +9.0 % at 6–7 min/km. On straight 30 s stretches alone: the PACE 3 alone +0.3 %, with the Stryd +2.6 %, the PACE 4 with the Stryd +6.8 % (from +4.9 to +8.9 % between runs).

Q: "Stryd zawyża dystans względem GPS o 6–9% na PACE 4 i o 2–5% na PACE 3. Co ma być wzorcem „poprawnych” danych przy ocenie Stryda w każdym biegu?" Options: GPS zegarka (porównanie tylko na pewnych odcinkach: prosto, stabilny sygnał, bez skoków pozycji; bieg ze słabym GPS dostaje niską pewność); GPS + znane dystanse (bieżnia 400 m, atestowane trasy); tylko GPS całego biegu.
A: "GPS zegarka (Rekomendowane)"
Q: "Błąd Stryda rośnie przy wolniejszym tempie (PACE 4: +6,4% przy 4:00–4:30/km, +9% przy 6–7 min/km). Jak dokładna ma być korekta?" Options: zależna od tempa (w każdym biegu współczynnik jako funkcja tempa); jeden na bieg; jeden na zegarek/okres.
A: "Zależna od tempa (Rekomendowane)"
Q: "Co zrobić z biegami, w których GPS nie nadaje się na wzorzec (bieżnia mechaniczna, tunel, gęste miasto, za mało pewnych odcinków)?" Options: model z innych biegów (korekta z dopasowania do biegów tego samego zegarka i okresu, przy tym samym tempie, oznaczona „z modelu”); zostawić dane Stryda.
A: "Model z innych biegów (Rekomendowane)"
A: "czy inne metryki tez sa zalezne ? dlugosc kroku ?"
The model checked the runner's files: without a pod the watch's step length is the speed × 60 / cadence (within 0.4 %); with the Stryd until 24 May 2026 the same, so 2–3 % too long with the speed; from 25 May 2026 (the last PACE 3 run and every PACE 4 run) a constant 13.3 % shorter than the pod's speed × 60 / cadence, whatever the run's error, so about 5 % too short at the pod's +7.5 %; the vertical ratio (oscillation over step length) with it. Cadence, ground contact time, vertical oscillation, power, form power, air power and leg spring stiffness do not depend on the pod's speed; efficiency, the pace curve and the load by pace are computed by the app from the speed. The model corrects the step length as the corrected speed × 60 / cadence and the vertical ratio from it.
A: "czy gdy predkosc bedzie z gps ... to nie bedziesz uzywal korekty ? ... mam na mysli gdy jutro pobiegnie z gpsem?"
The model checked: a run is taken for the pod's by the Stryd's metrics, which a run with the Stryd worn for its power and the watch's speed from the GPS still holds; its stretches would say +0 %, drawn toward the model's +7.5 % it would have been corrected by 2–3 %. On the runner's files a watch's distance from the GPS shares the GPS's noise: its straight stretches lie within 0.33–0.60 % of their line (the level 0.0–0.8 %), the Stryd's within 0.80–3.2 % (the level mostly +2 to +12 %). The model takes a run with at least 5 straight stretches, a spread under 0.7 % and a level within ±1.5 % as one whose speed came from the GPS: not corrected, left out of the model, shown so.

8 Dec 2026:
A: "w kadym biegu pokazuj co jest zrodlem predkosci i dystansu - stryd czy zegarek .... daj mozliwosc nadpisania"
A: "wlasnie .... doloz styda do listy sprzetu"
A: "nie chce aby ta kalibracja byla hardcoded"
A: "musi byc to powiazane ze sprzetem"
Q: "Stryd w liście sprzętu (jak buty: od–do, z możliwością nadpisania w biegu). Co ma przechowywać jego „kalibracja”?" Options: Liczona + ręczna (Aplikacja sama liczy błąd każdego Strydu z GPS (osobno dla każdego zegarka, w czasie) i pokazuje go przy sprzęcie; możesz wpisać własny współczynnik, który wtedy ma pierwszeństwo.); Tylko liczona z GPS (Błąd każdego Strydu wyliczany z prostych odcinków GPS jego biegów; nic do wpisywania.); Tylko ręczny współczynnik (Wpisujesz współczynnik kalibracji przy Strydzie (np. 93,0 %) i aplikacja dzieli przez niego prędkość; bez oceny z GPS.).
A: "Liczona + ręczna (Rekomendowane)"
Q: "Skąd aplikacja ma wiedzieć, że w biegu był Stryd?" Options: Ze sprzętu + wykrycie GPS (Stryd z listy sprzętu w dniu biegu (albo nadpisany w biegu); gdy dane biegu wyraźnie pokazują, że zegarek brał prędkość z GPS, bieg nie jest poprawiany. Przy dodawaniu Strydu aplikacja podpowie daty z biegów, w których są jego metryki.); Tylko ze sprzętu (Wyłącznie lista sprzętu i nadpisanie w biegu; żadnego wykrywania z danych.).
A: "Ze sprzętu + wykrycie GPS (Rekomendowane)"
A: "moze to przeniesc do sperzetu ... w settings ?" (asked of the foot pod's card in Settings, Data)

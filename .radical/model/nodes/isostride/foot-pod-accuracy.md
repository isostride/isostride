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
A: "Liczona + ręczna (Rekomendowane)" (superseded)
Q: "Skąd aplikacja ma wiedzieć, że w biegu był Stryd?" Options: Ze sprzętu + wykrycie GPS (Stryd z listy sprzętu w dniu biegu (albo nadpisany w biegu); gdy dane biegu wyraźnie pokazują, że zegarek brał prędkość z GPS, bieg nie jest poprawiany. Przy dodawaniu Strydu aplikacja podpowie daty z biegów, w których są jego metryki.); Tylko ze sprzętu (Wyłącznie lista sprzętu i nadpisanie w biegu; żadnego wykrywania z danych.).
A: "Ze sprzętu + wykrycie GPS (Rekomendowane)"
A: "moze to przeniesc do sperzetu ... w settings ?" (asked of the foot pod's card in Settings, Data)
A: "wroc do korekcji stryda ... upewnij sie ze aktualny algrotym est dobry ... dzisiaj mi pokazal +1.9% a zmienilem kalibracje na 104" (9 Dec 2026)
The model checked the run of 9 Dec 2026: its 37 straight stretches lie at −0.3 % (the median), the line through them at −0.7 % at its mean speed; the 20 runs before it at +7.5 to +9.7 %. The run was drawn toward them (the weight of 20 stretches) to +1.9 %, so its distance was cut 2 % too much. The FIT file does not hold the pod's factor. The runner's runs show a step of the same kind on 28 May 2026 (+3 % to +8 %); within one period the runs lie within ±3.5 % of its level.
A: "co bylo nie tak ?" (no requirement)
A: "momment to nie jest tak ze kazdy bieg jest kalibroany osobno?" (no requirement)
A: "ok jak jutro zmienie kalibracje na 103 to co wtedy>" (no requirement)
A: "ok chodzi o to ze kalibracja stryda jest pod buty ... kazdy ma inna"
A: "mozesz dodac w styddzie.. poke kalibrantion jako liste .. per buty ?" (superseded)
Q: "Lista kalibracji Stryda per buty: co ma oznaczać współczynnik wpisany przy parze butów?" Options: Ustawiony w zegarku (Rekomendowane); Korekta w aplikacji.
A: "Ustawiony w zegarku (Rekomendowane)" (superseded)
Q: "Czy aplikacja ma też sama oceniać Stryda osobno dla każdej pary butów, bez wpisywania czegokolwiek?" Options: Tak, zawsze per buty (Rekomendowane); Tylko gdy wpiszę współczynnik.
A: "Tak, zawsze per buty (Rekomendowane)"
A: "jest odwortnie .... jesli wynik stryda jest niedoszacowany to trzeba zmijszyc wspolczynnik" (superseded)
A: "ok przeprszam ... naodwrot ..powinno byc wiecej niz 104"
A: "nie rozumiem po co jest data przy kalibracji" (superseded)
A: "ok nie chce wpisywac aktualnej kalibracji ... rozgraniczaj tylko buty i sam licz z gps blad ... jak poprawie kalibracje w zegarku to blad poprostu bedzie mniejszy"
A: "po co ?" (asked of the pod's field "Współczynnik kalibracji", 93.7) The model removed the calibration factor typed at the pod: this answer supersedes "Liczona + ręczna".
A: "jak to rozumiec ... w kipsotrm obinzylem z 114 na 104 ... i mam -0.8 .. czyli powinienem miec 104.4 ... iles ustawic w puma?" (no requirement)
A: "pokazuje -0.8" (no requirement)
A: "teraz mam 104 - blad -0.8" (no requirement)
A: "w przypadku pum ile mam ustawic" (no requirement)
A: "czy blad jest rozny wraz z predkoscia?" (no requirement)
The model answered from the runner's runs: over all PACE 4 runs the error grows by 1.3 % for each m/s slower, over the last 20 by −0.6 % (flat); the Kiprun runs before the change at +7.3 % under 4:45/km, +7.5 % at 4:45–5:15, +6.6 % at 5:15–5:45.
A: "wypchnij pr" (no requirement)

---
id: "08488d9b-ba80-4c32-bde7-3e78624da970"
type: "need"
label: "Values, chart kinds, Compare's views"
kind: "stakeholder-note"
source: "The runner, in the session of 1 Dec 2026 (branch run-value-selection)"
---

The runner's words, verbatim, in order (questions asked by the model and the runner's answers marked Q/A).

Selection by values on the run chart:
- "na kazdym wykresie chce miec mozlisoc przesuwania linii poziomowej, gora i dol, tak aby przyciac selection ... nie w osi x tylko y, - taki nowy typ selection ... tylko w run"
  Q: What does the band between the lines do? A: "Filtr wartości". Q: Which metrics? A: "Wszystkie naraz (i)".
- "co sie stanie gdy ustawie zakresy na 2 wyrkesach naraz?" — "upewnij sie ze tak jest"
- "jak sa liczone przerwy ?"
- "troche lepije zaznaczaj to co jest wybrane ... mam na mysli na pojedynczysz wykresach linia ... i bloki pionowe", "jeszcze bardziej wyblaknij nie zaznaczony wykres", "usun znaczniki w postawi pionowtych pasow"
- "dodaj opcje usuwania zaznaczenie ... tzn przy takim zaznaczesaniu ... iukona zaznaczenia tez powinna sie pojawic"
- "ok ... dodaj teraz opcje .. gdy klikne na zakres ktory jest pokazany po lewej stronie wykresu to automatycznie tworzy sie selekcja", "nie widze gdzie mam klikac", "klikniecie powodu zaznaczenie, kolejne usuniecie zaznaczenia ... dzieki temu moge zaznaczyc kilka"
- "tak samo pokazuj selection czaswoe ... jako tabletka z mozliwosc anulowania"
- "chce miec mozliwosc po prawej strony tak samo zaznazenia strefy tak jak juz to dziala po lweej"
- "po przeladuowaniu strony ... run wraca do metryki pace .... inne wybrany metryki nie sa w url?", "znika 2-ie selection", "zobacz na query params"
- "odznaczenie metryki powinno czyscic selecke na tej metryce!!!"
- "teraz moze odznaczysz wszystkie metryki ... chce aby na wykresie byla zawsze przynajmniej jedna"
- "znacznik linii selekcji ... jest pop rawej ... ma byc tez po lewej, tak samo jak po prawej czyli na dole i na gorze"
- "pasek metryk sie przesuwa przy zaznaczeniu ... bo dochodzi kolor linii ... ma byc nierucomy linia ponizej ... ale tez nie przesuwac wykresu w dol", "linia odrobine nizsze ... na krawedzi tabletki", "malo widoczna ... grubsza?", "moze wypelniac .... caly dol tabletki?"
- "jesscze jedno .. jak zaznaczam zakres ... to juz wysweitla mi sie popup z parametrami w dnaych punkcie ...", "przy ruchu myszki z poza wykresu ... i zblcizaniu do wykresu od razu pokazuje sie ostatni punkt i dymek", "tylko z prawej strony, z lewej jest ok"
- "ok tweraz zaznaczenie strefy wchodzi na wykres... chce zby bylo poza wykresem", "jest lepiej ... niech te kolory sie rozciagaja jak najade myszka .... tak jak poprzednio .. ale tylko na zewnatrz nie na wykres", "wybrane maja tez przydka czarna obramowke .... moze niech zostana roszrzeczone?"
- "w trybie pelnoekranowym wykresu runa .. nie ma statstyk... dodaj je na dole"

Chart kinds of a run:
- "dodaj mozliwosc zmiany wykresu ... teraz jest to os czasu lub dystansu i metryka ... chce miec mozliwosc 1. distribution .... dystrybucja wartosci metryki ... rozklad? 2. zaleznosc metryki od metryki ... os x - metryka np. power, os y metryka predkosc"
  Q: How are several metrics laid out in the distribution? A: "Każda w swoim paśmie". Q: How are the relation's points shown? A: "srednia i odchylenie ???". Q: Whole run or the selection? A: "Tylko zaznaczenie".
- "wyglada dobrze przelocznaiki daj na prawo .. kolo selection i pinezki", "wroc... da je po lewej strony wykresow na krawdzi", "jako ikony - horyznotlanie ... na lewa od wykresow", "ok wertykalnie", "na lewo od wykresow"
- "przy wybranych 2 metryjach wykres x-y automatycznie je wybiersa ... daj tylko mozliowsc swap"
- "to penu wyposrdokuj z wyborem trybu wizualizacji ... ma byc postrrodku panelu wykresow ....", "ok to nie jestm dobryt pomysl bo sie przesuwa ... ma byc np. u gory ale nie przy samej krawedzi"

Compare rebuilt:
- "ok ... gdzie tego typu wizualizacje maja sens jeszce .. .w compare?", "zrob 2", "tzn 1 i 2"
- "ok ... nie o to mi chodzilo, po kolei w compare chce uzyc tego same co zrobilem dla runa ... tyko w konkesiecie segmenntow ... tzn zamiast trends, efforst a/b przelaczniki roznych wizualizacji na ktorych mozna pokazac dokladnie to co teraz jest w compare"
  Q: Which views? A: "W czasie, Rozkład, Zależność, czy a/b to nie zalezosc ?". Q: The A/B card and Performance's heart rate at pace? A: "Usuń oba". Q: Where does A/B go? A: "Podział w Rozkładzie". Q: The Efforts table? A: "Usuń ją".
- "pytanie czy a i b ... mozna pokazac na widoku zaleznosci?"
- "przegladnij pod wzgledem wizualnym i UX", "ok kontynuuj", "wykres nie jest na pelny ekran na wysokosc", "wykres ma wypelniac caly ekran"
- "ok teraz split by oraz wykres over time ... czy nie mozna tego zgenerowalizowac do ..... series i aggregated by?"
  Q: A verdict? A: "Bez werdyktu". Q: Aggregation in which views? A: "We wszystkich". Q: How many series? A: "Do 6, reszta „inne”".
- "popracuj od strony wizualnej", "series przenies na prawo od aggregated by ... i na itemy z series po prawej od przycisku series", "rozdziel wizualnie te 2 sekcjee aggreated by i series", "w series - domyslnie bez podzialu na buty"
- "ok aggreated by bedzie rozne dla typu wykresu ... w distirbtion ... chodzi o to jakie beda przedzaly czasu w series ... each effort or month t.."
  Q: Does the aggregation replace the values of a distribution? A: "Nie, wartość w histogramie". Q: Periods? A: "Okresy w każdej serii".
- "nie zastepuje wartosci ... ale rozdzielczoc histogramu ....", "domyslna rozdzieclzosc jako auto musi brac pod uwage metryke ..... i jej zakres ... mozesz to wziac ze stref", "gesciej prossze ..", "tetbno co 1 uderzenie, moc co 1 wat", "ok daj do do ustawien w settings"
- "ok przesun wybor metryk pod konkretne widoki ... w series .. tak jak teraz / w distribution na osie ... przycisk przy osi x i y z wyborami ... tak samo x-y"
  Q: What does the button at the distribution's Y axis choose? A: "A second metric". Q: Where do Over time's metric pills go? A: "Above the charts in the view (Recommended)".
- "w distribution mam series jako wszystkie segmenty ,.. czemu ciagle widze histogram 2d?"
- "ok ..w series .. aggregated tez zmien na resoution dla spojsnosci", "przcycisk series ... wyrownaj do prawej strony widgeta", "wybor wizualiacji przeusn troche w dol", "jeszcze bardziej ok 50 px", "aktulanie zaznaczony ma miec main color strony"
- "w series ... zrob tak samo ja kw pozostalych .. y series ... mozsz przyjmowac kilka wartosci, wtedy kilka wykresow", "co to  share of efforts ? nie lepiej dac none ?"
- "menu dolne ... kiepsko sie rozwija", "resolution daj w dolnym lewym rogu"
- "czy ma sens w compare?" (Even out to the same pace) — "momemnet ... a czy teraz tego same nie przeanlaizuje przy pomocy efficiency?" — "ok ... znaznacz tez co to zonacza"
- "przenies wyzej na lewo od save analsyis" (the data's chips)
- "i teraz te 3 przyciski ktore sa do wyboru wizualzacji daj horyzntowalnie nad wykresami", "takim samym stylem jak w pozosytalych miejscahc", "chodzi mi o to" (Performance's tabs), "nie az takie dlugie"
- "poproacuj teraz na ux wszystkich wykresow ... jakos tak pusto to wyglada", "brakuje znacznikow osi ... wartosci po najechaniu myszka ... heatmapa powinna byc 2 kolorowa... ustawiana w settingsach", "na linii trendu chce miec informacje"
- "jak bedzie ok to wypusc ... i uaktualknij strone i sscreenshoty uczywiscie"

Saved analyses:
- "czy parametry osi itp ... sa zapisywane w saved compare ?" (answered: yes, the whole link but the open analysis's id; the series hidden by their keys and the settings of Settings not)
- "ok stworz mi kilka domyslnych ... ale do dodaania .. tak jak zrobiles z tagami ... np. porownaj buty ...."
- "w saved comparisison daj mozliwosc wyszarzania widokow ktore nie maja sensu
dla danej analizy"
- "dodaj opisy do analiz .... sczegolnie jest to istotne w zapisanych analizach"

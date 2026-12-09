---
id: "db299f43-a8a3-427c-9a82-e06f7c501cf1"
type: "need"
label: "IMU sensor module"
kind: "brief"
source: "The runner, in the chat of 9 Dec 2026: their words, then their specification of 26 Oct 2026 pasted as it was (its tables flattened by the paste), then the model's questions (Q) and the runner's answers (A), verbatim, in order."
---

The runner's words, their specification pasted with them, and the questions asked by the model (Q) with the runner's answers (A), verbatim, in order, 9 Dec 2026.

A: (no requirement) "kolejny etap isostride to sensor: tu jest projekt ...."

Specyfikacja modułu IMU do analizy biegu
26 Oct 2026 · @Tomasz
Cel i zakres
Moduł to otwarty, tani rejestrator IMU do analizy techniki biegu: zapisuje surowe dane 833–1666 Hz na kartę i daje się sterować, zgrywać oraz podglądać przez Bluetooth. Specyfikacja opisuje prototyp v0.1 (części już zamówione) i docelową wersję oprogramowania v1.0.
Konfiguracja
Moduły
Do czego
Minimalna
1 (stopa)
kadencja, czas kontaktu, prędkość (ZUPT), uderzenie
Podstawowa
3 (obie stopy + miednica)
jak wyżej + symetria L/P, ruch miednicy
Rozszerzona
5 (+ obie piszczele)
jak wyżej + przyspieszenie piszczeli, kąt w stawie skokowym
Poza zakresem v1.0: aplikacja na telefon (wskazówki głosowe — później), analiza w chmurze, własna płytka PCB.
1. Sprzęt
Jeden moduł = mikrokontroler z Bluetooth, czujnik IMU ±32 g, karta microSD i akumulator LiPo w obudowie z PETG, ok. 63 × 39 × 15 mm i 20–23 g.
1.1 Komponenty (prototyp v0.1)
Element
Model
Kluczowe parametry
Mikrokontroler
Seeed XIAO nRF52840 (102010448)
Cortex-M4F 64 MHz, BLE 5.0, 2 MB QSPI flash, ładowarka LiPo, USB-C, 21 × 17,5 mm
Czujnik IMU
Adafruit LSM6DSO32 (4692)
akcelerometr ±4/8/16/32 g, żyroskop do ±2000 °/s, ODR do 6,66 kHz, FIFO 9 kB, SPI, wykrywanie ruchu
Pamięć
Adafruit Micro SD SPI/SDIO 3V (4682) + karta 8–64 GB
SPI 16 MHz, FAT32
Akumulator
LiPo 502030, 3,7 V, 300 mAh, z PCM
30 × 20 × 5 mm, ok. 6–7 g
Wyłącznik (opcja)
SS12D00
twarde odłączenie baterii na transport
Obudowa
wydruk PETG, korpus + pokrywka
62,8 × 39,2 × 14,6 mm z uszami, ścianki 1,6 mm, wkręt M2×8
Mocowanie
pasek z rzepem 20 mm
pod sznurówkami (but) lub przez pas (miednica)
Wibracja (opcja, miednica)
silniczek wibracyjny 10 mm 3 V + MOSFET AO3400 + dioda
pin D0, ok. 70 mA w impulsie, ok. 1 g; wskazówki w biegu (sekcja 3)
1.2 Połączenia
XIAO
LSM6DSO32
microSD
3V3 / GND
Vin / GND
3V3 / GND
D8 (SCK)
SCL
CLK
D10 (MOSI)
SDA
DI
D9 (MISO)
DO
DO
D1
CS
–
D2
–
CS
D3
INT1 (budzenie)
–
Akumulator na pady BAT+ / BAT− pod XIAO, przez wyłącznik na plusie. Czujnik przyklejony sztywno do dna obudowy, osie X i Y zgodne ze strzałkami na pokrywce.
1.3 Wymagania sprzętowe
Parametr
Wymaganie
Próbkowanie
833 Hz (domyślnie), 1666 Hz na stopach, 416 Hz na miednicy
Zakres
±32 g na stopach i piszczelach, ±16 g na miednicy; żyroskop ±2000 °/s
Czas pracy
≥ 4 h nagrywania z włączonym BLE; ≥ 4 tygodnie uśpienia
Masa
≤ 25 g z obudową (v0.1), cel ≤ 15 g (v2)
Odporność
pot i deszcz (bryzgi); praca 0–40 °C
Ładowanie
USB-C, ok. 100 mA, ok. 3 h od zera
Bezpieczeństwo
odcięcie przy < 3,45 V w firmware + PCM w ogniwie
Pobór prądu (szacunek do zmierzenia): nagrywanie ok. 8–15 mA, BLE połączony dodatkowo 1–3 mA, uśpienie głębokie kilka–kilkanaście µA.
1.4 Wariant v2 (mniejszy)
Pamięć XTSD 512 MB (Adafruit 4899) zamiast karty, LiPo 402025 ok. 150 mAh, bez wyłącznika: obudowa 51 × 25 × 11,7 mm, ok. 13–15 g. Dane zgrywane wyłącznie przez USB lub BLE.
2. Oprogramowanie
Oprogramowanie ma trzy części: firmware w module, aplikację na komputer (sterowanie, zgrywanie, podgląd przez Bluetooth) i dekoder do CSV. Zapis na kartę ma zawsze priorytet nad Bluetooth — żadna operacja BLE nie może przerwać nagrania.
2.1 Stany modułu
Ruch zawsze zaczyna nagrywanie; aplikacja łączy się w uśpieniu lekkim, a po 24 h bez ruchu moduł wyłącza Bluetooth.
Stan
Co robi
BLE
Wyjście
Uśpienie lekkie
czujnik czuwa na ruch, procesor śpi
ogłaszanie co 2 s, można się połączyć
ruch → Nagrywanie; połączenie → Czuwanie; 24 h bez aktywności → Uśpienie głębokie
Uśpienie głębokie
nRF52 System OFF, czujnik czuwa na ruch
wyłączony
ruch lub USB → restart
Czuwanie
połączony z aplikacją, nie nagrywa
aktywne
komenda START → Nagrywanie; rozłączenie → Uśpienie lekkie
Nagrywanie
zapis IMU na kartę
ogłaszanie lub połączenie, status 1 Hz, opcjonalnie podgląd
2 min bez ruchu, STOP, niska bateria → Uśpienie lekkie lub Czuwanie
Zgrywanie
wysyła plik przez BLE
aktywne, maks. przepustowość
koniec pliku lub ANULUJ → Czuwanie
USB
karta widoczna w komputerze jako dysk
wyłączony
odłączenie kabla → Uśpienie lekkie
Zgrywanie i tryb USB są niedostępne podczas nagrywania.
2.2 Firmware
• Platforma: Arduino, rdzeń Seeed nRF52 (Adafruit Bluefruit), SdFat 2.x, Adafruit TinyUSB (tryb dysku USB).
• Odczyt czujnika: FIFO z przerwaniem watermark, znacznik czasu czujnika co 8 próbek, znacznik przepełnienia FIFO w strumieniu.
• Zapis: bufor 4 kB, plik zarezerwowany z góry, sync() co 10 s (utrata zasilania = maks. 10 s danych), nowy plik po 128 MB bez przerwy w nagraniu.
• Budzenie i usypianie: próg ruchu 0,3 g, koniec nagrania po 120 s bezruchu, nagrania z < 20 s ruchu kasowane.
• Konfiguracja w pliku CONFIG.TXT na karcie i w pamięci flash; zmieniana z aplikacji.
• Aktualizacja firmware przez BLE (OTA DFU, serwis Adafruit BLEDfu) lub USB.
• Diody: 3× zielona = start, błysk co 5 s = nagrywa, 2× niebieska = plik zapisany, stała niebieska = połączony, czerwona = błąd (kod).
2.3 Format plików
Pliki RUN_xxxx.BIN: nagłówek 64 B, potem słowa 7 B (tag + 6 B danych) prosto z FIFO czujnika: akcelerometr, żyroskop, znacznik czasu, znaczniki własne. Wersja 2 nagłówka dodaje:
• czas UNIX startu nagrania (ms), ustawiany z aplikacji,
• rolę modułu (lewa stopa, prawa stopa, miednica, lewa/prawa piszczel),
• numer seryjny modułu i pełną konfigurację (ODR, zakresy).
Dekoder czyta obie wersje. Rozmiar: ok. 60 MB na godzinę przy 833 Hz.
2.4 Bluetooth (GATT)
Serwis
UUID
Charakterystyki
Device Information
0x180A
wersja firmware, wersja sprzętu, numer seryjny
Battery
0x180F
poziom baterii % (read, notify)
IMU Control (własny)
128-bit
Control Point (write + indicate), Status (read, notify 1 Hz), Config (read, write), File Data (notify), Live Data (notify)
DFU
Adafruit BLEDfu
aktualizacja firmware
Running Speed and Cadence
0x1814
etap 5: tempo i kadencja dla zegarka COROS
Komendy Control Point (1 bajt kodu + parametry, little-endian; odpowiedź przez indicate: kod + status):
Kod
Komenda
Parametry
0x01
START_REC
–
0x02
STOP_REC
–
0x10
LIST_FILES
– → lista: indeks, rozmiar, czas startu
0x11
GET_FILE
indeks, offset (wznawianie)
0x12
CANCEL
–
0x13
DELETE_FILE
indeks + token potwierdzenia
0x20
SET_TIME
czas UNIX w ms
0x21
SET_CONFIG / GET_CONFIG
pola konfiguracji
0x30
LIVE_START
częstotliwość podglądu, kanały
0x31
LIVE_STOP
–
0x40
IDENTIFY
mruganie diodą przez 5 s
0x41
SLEEP / REBOOT
–
Status (co 1 s): stan, nazwa bieżącego pliku, czas nagrania, wolne miejsce, napięcie baterii, liczba przepełnień FIFO, kod błędu.
2.5 Zgrywanie danych
1.  Przez BLE: aplikacja pobiera listę plików, potem plik w pakietach do 244 B (numer, offset, dane). Na końcu CRC32 całego pliku. Przerwane zgrywanie wznawia się od ostatniego offsetu. Wymagane BLE 2M PHY, MTU 247, Data Length Extension.
2.  Przez USB (szybka ścieżka): po podłączeniu kabla, gdy moduł nie nagrywa, karta pojawia się w komputerze jako dysk (USB Mass Storage).
3.  Wyjęcie karty — zawsze działa jako awaryjna droga.
Pliki zgrane i sprawdzone CRC aplikacja może usunąć z modułu (opcja, domyślnie wyłączona).
2.6 Podgląd na żywo
• Dane przerzedzone do 104 Hz (domyślnie) lub 52 Hz, 6 osi, int16: ok. 1,3 kB/s na moduł, wiele modułów naraz.
• Pełna częstotliwość (833 Hz, ok. 10 kB/s) tylko dla jednego modułu i tylko gdy nie nagrywa.
• Pakiet: numer, znacznik czasu czujnika, N próbek. Gubione pakiety są widoczne po numerach, ale nie są powtarzane.
• Metryki na żywo co krok (etap 3+): kadencja, czas kontaktu, pik przyspieszenia.
• Podgląd ma niższy priorytet niż zapis: przy przepełnieniu bufora BLE pakiety podglądu są odrzucane.
2.7 Synchronizacja czasu między modułami
• Aplikacja wysyła SET_TIME do wszystkich modułów przed biegiem i zapisuje opóźnienie połączenia; cel ±2 ms.
• Zapas: 3 podskoki obunóż na początku i końcu biegu, wyrównanie po pikach w analizie.
• Etap późniejszy: moduł na miednicy nadaje sygnał synchronizacji co 1 s, stopy go zapisują.
2.8 Aplikacja na komputer
• Python 3 + bleak (BLE na macOS, Windows i Linux), interfejs: okno z listą modułów i wykresami (np. PySide6 + pyqtgraph).
• Funkcje: wyszukiwanie i łączenie do 5 modułów, przypisanie ról, status i bateria, START/STOP wszystkich naraz, konfiguracja, podgląd wykresów na żywo, zgrywanie z paskiem postępu, automatyczny dekoder do CSV, eksport sesji (folder z plikami wszystkich modułów + plik opisu sesji JSON).
• Tryb wiersza poleceń do skryptów: imu scan, imu pull --all, imu live left_foot.
• Aplikacja na telefon — poza zakresem v1.0 (ten sam protokół, więc można ją dopisać później).
3. Wskazówki w czasie rzeczywistym (biofeedback)
Moduły same oceniają każdy krok względem limitów ustawionych w Studio i w ciągu ok. 1 s dają biegaczowi wskazówkę (wibracja, dźwięk, alert na zegarku) — bez telefonu i bez połączenia z komputerem w trakcie biegu.
Studio działa przed i po biegu; w trakcie biegu decyzje zapadają wyłącznie w modułach.
3.1 Przepływ pracy
1.  Pomiar: biegacz robi bieg diagnostyczny (np. 20–30 min w różnych tempach) z 3–5 modułami.
2.  Analiza w Studio: trener albo sam biegacz przegląda metryki i krzywe faz kroku, porównuje z normami i wcześniejszymi biegami, wybiera 1–3 rzeczy do poprawy.
3.  Profil limitów: Studio zamienia cele w reguły (np. kadencja 172–180, pik uderzenia piszczeli ≤ 8 g, kształt drugiego szczytu w paśmie wzorca).
4.  Symulacja (replay): Studio przepuszcza reguły przez nagrane biegi i pokazuje, ile i kiedy byłoby alarmów — żeby dobrać progi przed biegiem, a nie w trakcie.
5.  Wgranie: profil trafia przez BLE do modułów i jest zapisany w pamięci flash.
6.  Bieg: moduły liczą metryki co krok, oceniają reguły i wysyłają wskazówki; każdy alarm jest też zapisany w pliku z danymi.
7.  Ocena: po biegu Studio pokazuje, jak często były alarmy i czy metryka się poprawiła; kolejne biegi zawężają limity.
3.2 Metryki liczone w module (co krok)
Moduł
Metryka
Jednostka
Stopa
kadencja, czas kontaktu, czas lotu
kroki/min, ms
Stopa
pik uderzenia, tempo narastania obciążenia (loading rate)
g, g/s
Stopa
kąt stopy przy lądowaniu (pięta / śródstopie / przodostopie), pronacja: zakres i prędkość
°, °/s
Stopa
długość kroku i prędkość (ZUPT)
m, m/s
Piszczel
pik przyspieszenia piszczeli
g
Miednica
oscylacja pionowa, opadanie miednicy, rotacja, hamowanie
cm, °, g
Miednica (agregator)
symetria L/P: czas kontaktu, uderzenie
%
Każdy
profil fazy podparcia: krzywa sygnału w oknie kroku
wektor 32 punktów
Moduł na miednicy zbiera metryki ze stóp przez BLE (jest jednocześnie urządzeniem centralnym dla stóp), więc liczy symetrię i decyduje o wskazówkach dla całego ciała.
3.3 Typy reguł
Typ
Przykład
Jak działa
Próg
pik uderzenia > 8 g
wartość powyżej lub poniżej limitu
Pasmo
kadencja poza 172–180
wartość poza zakresem min–max
Symetria
różnica czasu kontaktu L/P > 4%
porównanie dwóch modułów
Profil krzywej
kształt drugiego szczytu poza pasmem wzorca
porównanie krzywej kroku ze wzorcem z Studio
Trend
czas kontaktu rośnie > 5% względem pierwszych 10 min
wykrywanie zmęczenia
Profil krzywej (np. drugi szczyt): Studio wyznacza z dobrych kroków wzorzec krzywej fazy podparcia (np. pionowe przyspieszenie miednicy albo stopy, przeskalowane do 32 punktów od lądowania do oderwania) i pasmo tolerancji wokół niego. Moduł porównuje każdy krok ze wzorcem i liczy:
• wysokość pierwszego i drugiego szczytu oraz ich stosunek,
• moment drugiego szczytu w fazie kontaktu (%),
• odchylenie od wzorca (RMS) i odsetek punktów poza pasmem.
Alarm, gdy dowolna z tych cech wypada poza limit ustawiony w Studio.
Każda reguła ma też: okno (np. 8 z ostatnich 10 kroków poza limitem), histerezę, przerwę między wskazówkami (domyślnie 45 s), rozgrzewkę (np. aktywna od 5. minuty), zakres tempa, w którym działa, priorytet i wzór wskazówki. Naraz aktywna jest tylko wskazówka o najwyższym priorytecie, żeby biegacz nie był zasypywany sygnałami.
3.4 Kanały wskazówek
Kanał
Co przekazuje
Wymaga
Wibracja w module na miednicy
wzór wibracji na regułę (np. 2 krótkie = kadencja, 1 długa = uderzenie)
silniczek wibracyjny 10 mm + tranzystor MOSFET + dioda, pin D0 (ok. 1 g, ok. 70 mA w impulsie)
Zegarek COROS Pace 4
alert kadencji i tempa natywnymi alertami zegarka
profil Running Speed and Cadence (etap 5)
Telefon + słuchawki
komunikat głosowy, np. „krótszy krok”
aplikacja mobilna (etap późniejszy)
Zapis
każdy alarm jako znacznik w pliku
nic dodatkowego
3.5 Protokół BLE (dodatkowe charakterystyki)
Charakterystyka
Kierunek
Zawartość
Profile
zapis / odczyt
profil reguł w formacie binarnym (do 4 kB, przesyłany w częściach z CRC), nazwa i wersja profilu
Stride Metrics
notify
metryki każdego kroku (ok. 20 B) — dla agregatora na miednicy i podglądu w aplikacji
Alerts
notify
id reguły, wartość, poziom, czas
Nowe komendy Control Point: PROFILE_ACTIVATE, PROFILE_DISABLE, CUE_TEST (wypróbowanie wzoru wibracji). Studio przechowuje profil jako JSON, a do modułu wysyła jego wersję binarną.
3.6 Wymagania
• Opóźnienie od spełnienia warunku reguły do wskazówki: ≤ 1 s.
• Ocena reguł nie może powodować przepełnień FIFO w nagraniu.
• Do 16 reguł na profil, do 4 profili w pamięci modułu.
• Wynik reguły w module musi być zgodny z wynikiem tej samej reguły w symulacji Studio (te same algorytmy w C i Pythonie, wspólne dane testowe).
4. Wymagania niefunkcjonalne i ograniczenia
Największe ograniczenie to przepustowość Bluetooth: godzina biegu (60 MB) zgrywa się przez BLE w ok. 10–30 minut, przez USB w ok. 1 minutę.
Obszar
Wymaganie
Ciągłość nagrania
0 przepełnień FIFO przy 833 Hz z włączonym statusem BLE; przy 1666 Hz dopuszczalne rzadkie, zgłaszane w pliku
Utrata danych
odłączenie zasilania traci maks. 10 s końcówki nagrania
Zgrywanie BLE
≥ 30 kB/s przy 2M PHY i MTU 247 (zmierzone na Macu); wznawianie od offsetu
Integralność
CRC32 każdego zgranego pliku, zgodność z kopią z karty
Podgląd na żywo
opóźnienie < 200 ms, 3 moduły po 104 Hz jednocześnie
Synchronizacja
różnica czasu między modułami ≤ 2 ms (test podskoków)
Bateria
czas pracy jak w 1.3; ostrzeżenie w aplikacji < 20%
Bezpieczeństwo BLE
parowanie (bonding) z zaufanym komputerem; usuwanie plików tylko z tokenem potwierdzenia
Otwartość
kod firmware, aplikacji, dekodera i pliki obudowy na licencji open source (np. MIT; CERN-OHL dla sprzętu)
Ograniczenia znane z góry: BLE i zapis dzielą jeden procesor, więc podgląd pełnej częstotliwości podczas nagrywania nie jest obsługiwany; czujnik nie ma magnetometru, więc obrót w płaszczyźnie poziomej dryfuje.
5. Etapy i kryteria odbioru
Każdy etap kończy się działającym modułem do biegania; Bluetooth dochodzi stopniowo, zaczynając od sterowania.
Etap
Zakres
Kryterium odbioru
0
Zapis na kartę, budzenie i usypianie, dekoder (firmware v0.1 — gotowy, niezweryfikowany na sprzęcie)
30 min biegu bez luk; plik dekoduje się, moduł leżący płasko pokazuje ok. 1 g na osi Z
1
BLE: status, bateria, START/STOP, konfiguracja, IDENTIFY; aplikacja: lista modułów
aplikacja widzi 3 moduły, uruchamia i zatrzymuje nagrywanie wszystkich naraz
2
Zgrywanie: lista plików, pobieranie z CRC i wznawianiem; tryb dysku USB
10 min biegu zgrane przez BLE w < 5 min, CRC zgodne z plikiem z karty
3
Podgląd na żywo 104 Hz, wykresy w aplikacji
3 moduły na żywo przez 5 min bez przepełnień FIFO w nagraniu
4
Synchronizacja czasu (SET_TIME), nagłówek v2 z rolą i czasem UNIX
test podskoków: różnica między modułami ≤ 2 ms
5
Prędkość (ZUPT) w module + Running Speed and Cadence dla COROS Pace 4
tempo na zegarku w granicach 5% na bieżni lekkoatletycznej
6
Aktualizacja firmware przez BLE (OTA DFU)
aktualizacja z aplikacji bez kabla, moduł działa po restarcie
7
Metryki co krok w module (stopa, piszczel, miednica), Stride Metrics przez BLE, agregator symetrii na miednicy
metryki z modułu zgodne z analizą w Pythonie tego samego nagrania (różnica ≤ 2%)
8
Reguły i alarmy: profil przez BLE, wibracja w module miednicy, znaczniki alarmów w pliku
reguła kadencji 172–180 daje wibrację ≤ 1 s po wyjściu poza pasmo, bez luk w nagraniu
9
Studio: edytor profilu, wzorzec krzywej (drugi szczyt), symulacja reguł na nagraniach, raport postępu
symulacja w Studio i alarmy z modułu na tym samym biegu dają te same momenty alarmów
Otwarte pytania:
[ ] Czy w trybie uśpienia lekkiego ogłaszać się przez 24 h (szybkie połączenie), czy od razu przechodzić w uśpienie głębokie (dłuższa bateria)?
[ ] Pobór prądu do zmierzenia na prototypie w każdym stanie.
[ ] Biblioteka GUI aplikacji: PySide6 + pyqtgraph czy aplikacja w przeglądarce (Web Bluetooth w Chrome)?

Q: "Od czego zaczynamy etap „sensor”? (Specyfikacja ma etapy 0–9; w repo isostride nie ma jeszcze nic o IMU, a na dysku w /Volumes/data/Dev nie znalazłem firmware v0.1, który spec nazywa „gotowym”.)"
A: (no requirement) "Model + plan (Recommended)" — "Spec jako need w modelu Radical, wymagania EARS, ADR-y (miejsce w repo, aplikacja, wspólne algorytmy), szkielet folderów; bez kodu firmware na razie."
Q: "Aplikacja do sterowania, zgrywania i podglądu (i później Studio): Python (PySide6 + bleak) jak w specyfikacji, czy część isostride w Chrome przez Web Bluetooth? (isostride już działa tylko w Chrome/Edge i pisze do folderu użytkownika, więc nagrania IMU mogłyby leżeć obok plików FIT.)"
A: "Web Bluetooth w isostride (Recommended)" — "Ekran „Sensors” w aplikacji: lista modułów, START/STOP, zgrywanie do .isostride/, podgląd, potem Studio. Algorytmy kroku w C kompilowane też do WASM — ten sam kod w module i w symulacji. CLI (imu scan/pull) jako skrypt Node."
Q: "Gdzie ma leżeć kod modułu (firmware, pliki obudowy, dekoder)? Repo isostride/isostride jest publiczne na MIT, a spec i tak zakłada open source (MIT + CERN-OHL dla sprzętu)."
A: "W monorepo isostride (Recommended)" — "Nowe foldery, np. sensor/firmware, sensor/hardware (CERN-OHL), sensor/decoder; jeden model Radical, jeden CI (dodatkowo build firmware przez arduino-cli)."
Q: "Czy masz już kod firmware v0.1 (spec: „gotowy, niezweryfikowany na sprzęcie”) i czy części już dotarły?"
A: (no requirement) "Nie ma kodu, piszemy" — "Firmware v0.1 powstaje od zera tutaj."
Q: "Czy zrobić commit na nowej gałęzi od `master` (np. `sensor-model`) i otworzyć PR?"
A: (no requirement) "tak"
A: (no requirement) "mam juz sprzet  ... kupilem"
Q: "Czy moduł jest już zlutowany i połączony według tabeli 1.2 (D8/D9/D10 SPI, D1 CS czujnika, D2 CS karty, D3 INT1), czy części leżą osobno? Ile modułów: jeden do testów, czy od razu 3 (stopy i miednica)?"
A: (no requirement) "nic nie zlutowane ... mam 1 komplet"
Q: (the runner) "nie mam karty micro sd dzisiaj .. .czy jest konieczna ?"
A: (the model, no requirement) Not for today's bring-up: the LEDs, the battery, the IMU on SPI and its INT1 are checked without it, the card's lines then FAIL. It is needed for stage 0 itself (30 min recorded to the card); the XIAO's 2 MB QSPI flash holds only about 3 minutes at 833 Hz.
A: (no requirement) "ok mam karte ... narysuj mi schemat polaczen w sposob graficzny"
Q: (the runner) "czy lutowac normalnei kablami?"
A: (the model, no requirement) Not at first: header pins on the three boards and a breadboard with jumper wires for the bring-up test, nothing soldered between the boards. In the case: thin stranded silicone wire (28–30 AWG), as short as the case allows, the joints held by a drop of hot glue against the running's vibration; ordinary thick wire is too stiff for the 15 mm case and breaks at the joint.
Q: (the runner) "co to jest plytka stykowa?"
A: (the model, no requirement) A breadboard: a plastic board of holes joined underneath in strips, the boards' header pins pushed into it and joined by jumper wires without soldering; a half-size one (400 points) and male–male jumper wires.
Q: (the runner) "czy sa filamenty do drukarki ktore moga zastapic kabel?"
A: (the model, no requirement) They exist (carbon-filled PLA such as Proto-pasta, copper-filled Electrifi), but not for this module: carbon PLA conducts thousands of times worse than copper, a few centimetres of it are hundreds to thousands of ohms; Electrifi conducts well enough for signals but prints only on a multi-material printer at low temperature and joins badly to the boards' pads. Silicone wire laid in channels printed in the case instead; a board of its own (PCB) is outside v1.0 in the specification.
Q: (the runner) "czy plytke moge wydrukowac przy pomocy drukarki 3d ?"
A: (the model, no requirement) Not a working one: a printer makes the base but not copper paths; the ways around it (conductive filament, copper tape or wire in printed grooves, the printer drawing a mask on copper-clad board for etching) are fiddly and less reliable than wire. For this prototype a perfboard (płytka uniwersalna) cut to the case; a real PCB ordered from a board house for v2.
A: (no requirement) "to wrzuc w pr"

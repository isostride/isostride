---
id: "0a27b19d-a418-49b0-a975-8ca588ffe672"
type: "need"
label: "Training planner"
kind: "stakeholder-note"
source: "The runner, in the chat of 8 Dec 2026, verbatim, in order; the model's questions marked Q, the runner's answers A."
---

The runner's words, verbatim, in order (questions asked by the model marked Q, the runner's answers A), 8 Dec 2026.

A: (the runner's question that started it was asked in a chat the model no longer holds) "jesli chodzi o planner, to chce mozliwosc importu z coros hub oraz tworzeniw isostryd bezpisrednio ... jesli chdoz i o mozliwosci planowania to wszystko to co jest w coros hub"
Q: "Planer: czy treningi zaplanowane w isostride mają też trafiać do COROS (na zegarek), czy wystarczy import z COROS do isostride?"
A: "W obie strony (Rekomendowane)" — "Import harmonogramu, biblioteki i planów z COROS; trening/plan zrobiony w isostride można wysłać do COROS, żeby był na zegarku."
Q: "Gdzie ma żyć planer w aplikacji?"
A: "Log + ekran Plan (Rekomendowane)" — "Zaplanowane treningi w kalendarzu Logu (przyszłe dni; przeszłe: plan vs wykonanie), a biblioteka treningów i plany wielotygodniowe na osobnym ekranie Plan."
Q: "Jakie sporty planujemy? COROS Training Hub ma bieg, trail, rower, pływanie, siłownię, triathlon."
A: "Bieg + trail (Rekomendowane)" — "Isostride analizuje biegi; rower/pływanie/siła tylko jako wpis w kalendarzu (nazwa, czas, notatka), bez kreatora struktury."
Q: "To duża funkcja. Jak ją dzielimy na PR-y?"
A: (no requirement) "Jeden duży PR"
A: "cce mozliwosc importu i eksprotu ... przez mcp corosa"
A: (the planner shown at http://localhost:3000/plan) "ok przegladnij wszystko, zaproponuj uproszczenia ..."
Q: (the model's proposals, among them) "Edycja przez wspólny EditDialog ... Na karcie zostają: Edytuj, wysłanie do COROS i „Zachowaj w bibliotece”." · "„Zrobione biegiem” (ręczny wybór biegu do planu) ... Proponuję wyrzucić." · "„Przenieś/Kopiuj na dzień poniżej” plus pole daty w oknie dnia dublują przeciąganie w kalendarzu ... Proponuję zostawić je w EditDialog jako pole „Dzień” treningu: zmiana daty i Zapisz przenosi trening." · "Rekomenduję zrobić A, B, C, D oraz 14 i 15."
A: (no requirement) "tak"
A: (no requirement) "ok kolejne sugestie?"
Q: (the model's suggestions) "1. Utrata niezapisanych zmian ... w planach zapisywać od razu, bez przycisku Zapisz, i to polecam." · "2. Podwójne nałożenie planu ... Proponuję ostrzeżenie, gdy nowe nałożenie zachodzi na istniejące, z opcją zastąpienia." · "3. Model Radical ... poprawka README" · "4. Prawdziwy COROS" · "5. Commit i PR" · "6. Prognoza formy ... pokazać przewidywaną formę i zmęczenie na dniu startu." · "7. Tempo przy danym tętnie z Twoich biegów." · "8. Przeciąganie w siatce planu, tak jak w kalendarzu Logu: przeniesienie albo kopia z Alt." · "9. Konflikt z COROS ... pokazać, których treningów to dotyczy, i dać wybór „weź wersję z COROS”."
A: (no requirement) "idz po koleji .. 1,2,3,4,5 i pozniej 6,7,8,9 ... wszystko w 1 pr"

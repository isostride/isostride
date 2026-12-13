/**
 * The words of the demo runner's own entries (titles, notes, the names of tags and gear), in the
 * languages of the app: they are data of the demo folder, written once in the language the app is in
 * when the demo is made, as a runner would have typed them.
 */
export type DemoLang = 'en' | 'pl';

export interface Words {
  /** the workout types of the tag dictionary: easy, long, tempo, intervals, hills, race, test */
  types: Record<'easy' | 'long' | 'tempo' | 'intervals' | 'hills' | 'race' | 'test', string>;
  cue: string;
  reps(n: number, what: string): string;
  hills(n: number, metres: number): string;
  fartlek(n: number): string;
  steady(minutes: number): string;
  tempo(minutes: number): string;
  longFast: string;
  longBlocks: string;
  trial(metres: number): string;
  trackRace(metres: number): string;
  roadRace(km: number): string;
  half: string;
  test: string;
  /** notes, by the week of the story */
  notes: Record<number, string>;
  gear: { daily(n: number): string; tempo(n: number): string; race: string; strap: string };
  blocks: { tenMinutes: string; kilometres: string; easy: string; long: string };
  /** the planner's (user/plan.json): the names of runs without a title, what each kind of workout is, the two plans of weeks */
  planner: {
    easy(km: number): string;
    strides(km: number): string;
    long(km: number): string;
    about: Record<'easy' | 'long' | 'tempo' | 'intervals' | 'hills' | 'race' | 'test', string>;
    autumn: { name: string; overview: string };
    base: { name: string; overview: string };
  };
  /** the notes of the measurements of the runner's values (core/settings/measurements) */
  measured: { restMorning: string; maxTest: string; lab: string };
  /** the saved analyses: each a name and what it is for (its description) */
  analyses: Record<'kilometres' | 'shoes' | 'easy' | 'paceHr' | 'long', { name: string; about: string }>;
}

export const WORDS: Record<DemoLang, Words> = {
  en: {
    types: { easy: 'easy', long: 'long', tempo: 'tempo', intervals: 'intervals', hills: 'hills', race: 'race', test: 'test' },
    cue: 'quick steps',
    reps: (n, what) => `${n} × ${what}`,
    hills: (n, metres) => `Hills ${n} × ${metres} m`,
    fartlek: (n) => `Fartlek ${n} × 2 min`,
    steady: (minutes) => `Steady ${minutes} min`,
    tempo: (minutes) => `Tempo ${minutes} min`,
    longFast: 'Long run, fast finish',
    longBlocks: 'Long run with 3 × 3 km',
    trial: (metres) => `${metres} m time trial`,
    trackRace: (metres) => `${metres} m, track`,
    roadRace: (km) => `${km} km road race`,
    half: 'Half marathon',
    test: 'Test: 3 min + 12 min all-out',
    notes: {
      9: 'First run after a cold. Easy.',
      25: 'First half marathon. Went out too fast, paid for it after 15 km.',
      59: 'The calf holds. Short and easy for now.',
      77: 'Even pace all the way this time.',
      96: 'Headwind on the way back.',
      102: 'Flat course, no wind.',
    },
    gear: { daily: (n) => `Cruise ${n}`, tempo: (n) => `Tempo ${n}`, race: 'Carbon racer', strap: 'Chest strap' },
    blocks: { tenMinutes: '10-minute effort', kilometres: '1 km reps', easy: 'Easy runs', long: 'Long runs' },
    analyses: {
      kilometres: { name: '1 km reps over two years', about: 'Pace, heart rate and ground contact of every 1 km rep, each with its trend: faster at the same heart rate as the training took hold.' },
      shoes: { name: 'Session shoes compared', about: 'Ground contact of the 1 km reps in each pair of session shoes, at the same pace: the faster pairs shorten it.' },
      easy: { name: 'Easy runs: heart rate and efficiency', about: 'The easy runs month by month, at the same pace: the heart rate falls and the efficiency rises as fitness grows.' },
      paceHr: { name: 'Easy runs: pace against heart rate', about: 'How fast the easy runs went at each heart rate, every run a point: the line moves up as fitness grows.' },
      long: { name: 'Long runs: pace and heart rate', about: 'Where the long runs spent their time, pace against heart rate: the darker a cell, the more efforts in it.' },
    },
    measured: { restMorning: 'Mean of a week of mornings, lying down', maxTest: 'Hill test: 3 × 3 min, the last all out', lab: 'Lab test on a treadmill' },

    planner: {
      easy: (km) => `Easy ${km} km`,
      strides: (km) => `Easy ${km} km with strides`,
      long: (km) => `Long run ${km} km`,
      about: {
        easy: 'Conversational: heart rate zone 2.',
        long: 'Long and steady, heart rate zone 2; the fast part, when there is one, at the end.',
        tempo: 'Comfortably hard, on the river path or the perimeter; warm-up and cool-down easy.',
        intervals: 'On the track, the lap button at each rep and each jog.',
        hills: 'Up the hill hard, jog down; two loops of the park before and after.',
        race: 'Warm-up, strides, then the race; a jog to cool down.',
        test: '3 minutes and 12 minutes all out, a long jog between: the critical speed measured.',
      },
      autumn: { name: 'Autumn on the road', overview: 'Eight weeks of road races: a 10 km, a 5 km, a half marathon and a last 5 km, the sessions kept between them.' },
      base: { name: 'Base after the break', overview: 'Two easy weeks after the season, then a base of hills, fartlek and steady runs, the long run growing.' },
    },
  },
  pl: {
    types: { easy: 'spokojny', long: 'długi', tempo: 'tempo', intervals: 'interwały', hills: 'podbiegi', race: 'zawody', test: 'test' },
    cue: 'szybki krok',
    reps: (n, what) => `${n} × ${what}`,
    hills: (n, metres) => `Podbiegi ${n} × ${metres} m`,
    fartlek: (n) => `Zabawa biegowa ${n} × 2 min`,
    steady: (minutes) => `Bieg ciągły ${minutes} min`,
    tempo: (minutes) => `Tempo ${minutes} min`,
    longFast: 'Długie wybieganie z szybką końcówką',
    longBlocks: 'Długie wybieganie z 3 × 3 km',
    trial: (metres) => `Sprawdzian ${metres} m`,
    trackRace: (metres) => `${metres} m, stadion`,
    roadRace: (km) => `Bieg uliczny ${km} km`,
    half: 'Półmaraton',
    test: 'Test: 3 min + 12 min na maksa',
    notes: {
      9: 'Pierwszy bieg po przeziębieniu. Spokojnie.',
      25: 'Pierwszy półmaraton. Za szybki początek, po 15 km było ciężko.',
      59: 'Łydka trzyma. Na razie krótko i spokojnie.',
      77: 'Tym razem równe tempo od startu do mety.',
      96: 'W drodze powrotnej wiatr w twarz.',
      102: 'Płaska trasa, bez wiatru.',
    },
    gear: { daily: (n) => `Cruise ${n}`, tempo: (n) => `Tempo ${n}`, race: 'Startówki z płytką', strap: 'Pas piersiowy' },
    blocks: { tenMinutes: 'Wysiłek 10 minut', kilometres: 'Powtórzenia 1 km', easy: 'Spokojne biegi', long: 'Długie wybiegania' },
    analyses: {
      kilometres: { name: 'Powtórzenia 1 km przez dwa lata', about: 'Tempo, tętno i kontakt z podłożem każdego powtórzenia 1 km, każde ze swoim trendem: szybciej przy tym samym tętnie, gdy trening zaczął działać.' },
      shoes: { name: 'Porównanie butów treningowych', about: 'Kontakt z podłożem na powtórzeniach 1 km w każdej parze butów treningowych, przy tym samym tempie: szybsze pary go skracają.' },
      easy: { name: 'Spokojne biegi: tętno i efektywność', about: 'Spokojne biegi miesiąc po miesiącu, przy tym samym tempie: tętno spada, a efektywność rośnie wraz z formą.' },
      paceHr: { name: 'Spokojne biegi: tempo a tętno', about: 'Jak szybko szły spokojne biegi przy każdym tętnie, każdy bieg to punkt: linia idzie w górę wraz z formą.' },
      long: { name: 'Długie biegi: tempo i tętno', about: 'Gdzie długie biegi spędzały czas, tempo względem tętna: im ciemniejsza komórka, tym więcej w niej wysiłków.' },
    },
    measured: { restMorning: 'Średnia z tygodnia poranków, na leżąco', maxTest: 'Test pod górę: 3 × 3 min, ostatni na maksa', lab: 'Test w laboratorium na bieżni' },

    planner: {
      easy: (km) => `Spokojnie ${km} km`,
      strides: (km) => `Spokojnie ${km} km z przebieżkami`,
      long: (km) => `Długie wybieganie ${km} km`,
      about: {
        easy: 'W tempie rozmowy: strefa tętna 2.',
        long: 'Długo i równo, strefa tętna 2; szybsza część, jeśli jest, na końcu.',
        tempo: 'Mocno, ale pod kontrolą, nad rzeką albo na pętli; rozgrzewka i schłodzenie spokojnie.',
        intervals: 'Na stadionie, okrążenie zegarka na każdym powtórzeniu i każdej przerwie.',
        hills: 'Mocno pod górę, truchtem w dół; przed i po dwie pętle parku.',
        race: 'Rozgrzewka, przebieżki, potem start; na koniec trucht.',
        test: '3 minuty i 12 minut na maksa, między nimi długi trucht: pomiar prędkości krytycznej.',
      },
      autumn: { name: 'Jesień na ulicy', overview: 'Osiem tygodni startów ulicznych: 10 km, 5 km, półmaraton i ostatnie 5 km, między nimi zwykłe akcenty.' },
      base: { name: 'Baza po przerwie', overview: 'Dwa spokojne tygodnie po sezonie, potem baza: podbiegi, zabawa biegowa i biegi ciągłe, coraz dłuższe wybieganie.' },
    },
  },
};

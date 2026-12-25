import type { ReactNode } from 'react';
import { APP_HOST, APP_URL, REPO_URL } from './links';

/**
 * The site in English and Polish (the runner asked for a Polish version
 * of the home page too; requirement "Site in English and Polish"): the same page, each text in
 * both languages, English at /, Polish at /pl.
 */
export type Lang = 'en' | 'pl';
export const LANGS: readonly Lang[] = ['en', 'pl'];
/** The address of the page in each language. */
export const HREF: Record<Lang, string> = { en: '/', pl: '/pl' };
/** Where a language's screenshots of the app are: the app in that language (public/shots, public/shots/pl). */
export const SHOTS: Record<Lang, string> = { en: '/shots', pl: '/shots/pl' };

const GH = <a href={REPO_URL}>source on GitHub</a>;
const GH_PL = <a href={REPO_URL}>kod na GitHubie</a>;
const APP = <a href={APP_URL}>{APP_HOST}</a>;
const REPO = (word: string) => <a href={REPO_URL}>{word}</a>;

export interface Content {
  title: string;
  description: string;
  ogAlt: string;
  home: string;
  sections: string;
  nav: [id: string, label: string][];
  openApp: string;
  /** the demo: its button, what it is, and its link in the caption of the first screenshot */
  demo: { cta: string; note: string; inCaption: string };
  source: string;
  /** the link to the page in the other language: its name in that language, its short name */
  other: { name: string; short: string };
  hero: { h1: string; lead: string; facts: ReactNode };
  heroShot: { alt: string; caption: string };
  openFull: string;
  why: { h2: string; paragraphs: string[] };
  local: { h2: string; lead: string; qa: [string, string][] };
  diagram: {
    label: string; computer: string; watch: string; exports: string; folder: string; folderHolds: string;
    reads: string; writes: string; browser: string; runsHere: string; nothing: string; noServer: string;
  };
  metrics: { h2: string; lead: string; rows: [string, string][]; shots: [name: string, alt: string, caption: string][] };
  /** the Motion screen: the technique of running measured from a video */
  motion: { h2: string; lead: string; rows: [string, string][]; shots: [name: string, alt: string, caption: string][] };
  models: { h2: string; lead: string; what: string; method: string; rows: [string, string][]; shots: [name: string, alt: string, caption: string][] };
  /** the training log beside the analysis (IsoStride is not only for analysis: it is partly a log too, though the weight stays on the analysis) */
  log: { h2: string; lead: string; rows: [string, string][]; shots: [name: string, alt: string, caption: string][] };
  open: {
    h2: string; lead: string; rows: [string, ReactNode][];
    invite: { h3: string; text: string; idea: string; pr: string };
  };
  start: { h2: string; steps: ReactNode[] };
  foot: { source: ReactNode; notes: string; powered: string };
}

const MODEL_ROWS_EN: [string, string][] = [
  ['Training load of a run', 'Banister TRIMP (1991), Edwards TRIMP (1993), rTSS, power TSS'],
  ['Fitness, fatigue and form', 'Banister’s impulse-response model (CTL, ATL, TSB), also fitted to your own results'],
  ['Critical speed and D′, critical power and W′', 'Monod and Scherrer (1965)'],
  ['Race time predictions', 'Riegel’s power law (1981), or the whole curve below'],
  ['The whole curve, from a sprint to two hours', 'Péronnet and Thibault (1989) for pace, the omni-domain model of Puchowicz, Baker and Clarke (2020) for power; chosen in Settings in place of Riegel and critical speed'],
  ['How the curves are fitted', 'To your best efforts as their envelope: no best lies above the curve, and easy runs below it do not pull it down'],
  ['What if', 'An effort or weeks of training load that did not happen, run through the same models: the curve, predictions and form beside the real ones'],
  ['VO2max', 'From heart rate, and VDOT after Daniels and Gilbert (1979)'],
  ['Intensity distribution', 'Time at low, moderate and high intensity after Seiler: under 82 %, 82–87 % and above 87 % of the maximum heart rate'],
  ['Aerobic efficiency', 'Efficiency factor and pace to heart rate decoupling'],
];

export const CONTENT: Record<Lang, Content> = {
  en: {
    title: 'IsoStride · an open platform for analysing your running training',
    description: 'IsoStride analyses your running: every metric in the FIT files from your watch, your technique from a video, performance models from the literature, and a log of your runs and measurements. Open source, in your browser, with no account and no cloud: your data stays on your computer.',
    ogAlt: 'The Dashboard of IsoStride, on demo data',
    home: 'IsoStride, home',
    sections: 'Sections',
    nav: [['why', 'Why'], ['local', 'Your data'], ['metrics', 'Metrics'], ['motion', 'Technique'], ['models', 'Models'], ['log', 'Training log'], ['open', 'Open platform']],
    openApp: 'Open the app',
    demo: {
      cta: 'Try the demo',
      note: 'The demo opens the app on two years of training of a sample runner, generated in your browser. No files needed, nothing to install.',
      inCaption: 'Open the demo',
    },
    source: 'Source on GitHub',
    other: { name: 'Polski', short: 'PL' },
    hero: {
      h1: 'IsoStride is an open platform for analysing your running training.',
      lead: 'It reads the FIT files from your watch, measures your running technique from a video and analyses it all in your browser: every metric, the same segment over months, models of your fitness, with a log of your runs and measurements. No account, no cloud: your data stays on your computer.',
      facts: <>Free, MIT licence · {GH} · Chrome, Edge, Opera, Safari or Firefox on a computer</>,
    },
    heroShot: {
      alt: 'The Dashboard of IsoStride: this week’s running, form, the last run, fitness and fatigue, critical speed and recent runs.',
      caption: 'The Dashboard. The screens on this page show demo data; click one to open it full size.',
    },
    openFull: 'Open full size.',
    why: {
      h2: 'Why it exists',
      paragraphs: [
        'Most running apps are training logs. They record what you did: the calendar, the weekly totals, the plan. Their tools for analysing and comparing the data are limited.',
        'The tools that go deeper are mostly closed services: you upload your runs, you cannot see how a figure is computed, and you cannot add a model of your own. Open tools of this kind for running are hard to find.',
        'IsoStride starts from the other end. You can look at any metric in the file, follow the same segment across months, compare one group of efforts with another, measure your technique from a video, and run the performance models on your own history, with the code open and the data on your disk.',
        'The log is there too, because the analysis needs it. Your runs sit in a calendar, and next to them what you measure of yourself: resting heart rate, thresholds, a VO2max from the lab. A value counts from the day you measured it, so an old run is still analysed with what was true back then. There is a planner too, for workouts and plans of weeks, kept in step with COROS; there is no feed and no sharing. Runs come in as FIT files, exported by hand or fetched from your COROS account.',
      ],
    },
    local: {
      h2: 'Local and open source',
      lead: 'Runs are health data, with the places where you live and train. IsoStride is built so that they never leave your computer.',
      qa: [
        ['Where is my data?', 'In Chrome, Edge or Opera: in a folder you choose on your disk. IsoStride reads the FIT files there and writes what it computes next to them, in .isostride/, as JSON files you can open, copy or delete. Safari and Firefox cannot open a folder, so there the FIT files you add are copied into the browser’s own storage on this computer: clearing the site’s data in the browser removes them. The app always shows where your data are.'],
        ['What is sent to a server?', 'Nothing. There is no server and no account. The app is a static web page; your files are read by your browser and never uploaded. The network is used only for the map background, off until you switch it on; for the neural networks of Motion, some 470 MB downloaded once from this app’s address before your first video is analysed; and for COROS if you connect it: then your browser talks to COROS directly and downloads your runs from it.'],
        ['Can I check that?', 'Yes. The code is on GitHub, with its tests. You can read it, build it and run it yourself.'],
        ['Which watches?', 'Any watch that exports FIT files. It is tested on files from COROS and Garmin; files from Suunto, Wahoo or Polar should read too, and if one does not, an issue with the file helps.'],
        ['Can it fetch my runs from COROS?', 'Yes. On the Data screen, under Integrations, connect your COROS account: you sign in on COROS’s own page, and IsoStride downloads the FIT files of your runs into your folder, the last 30 days first, then what is new each time you fetch. The sign-in stays in your browser, and the files go straight from COROS to your disk. COROS allows 50 files a day, so a long history comes in over a few days. Your COROS calendar, workouts and plans can be imported into the planner too, and what you plan here sent back to COROS and your watch.'],
      ],
    },
    diagram: {
      label: 'Diagram: your watch exports FIT files into a folder you choose. IsoStride, in your browser, reads them and writes its results back into the folder. Both are on your computer. Nothing is uploaded: there is no server and no account.',
      computer: 'your computer', watch: 'Your watch', exports: 'exports FIT files', folder: 'A folder you choose', folderHolds: 'FIT files and .isostride/',
      reads: 'reads', writes: 'writes', browser: 'Your browser', runsHere: 'IsoStride runs here', nothing: 'Nothing is uploaded', noServer: 'no server, no account',
    },
    metrics: {
      h2: 'Analysis of metrics',
      lead: 'Every numeric field in the file is a metric: pace, heart rate, cadence, ground contact time, vertical oscillation, step length, power, and whatever else your watch or its apps record, for example COROS Form Power, Garmin stance time balance or the fields of Stryd.',
      rows: [
        ['A single run', 'Up to four metrics on one chart, with your zones, the laps and the map. Select a part of the run by time or by values, say heart rate between 150 and 160 bpm, and get its statistics; or see how a metric is spread over the run, and one metric against another.'],
        ['Laps one by one', 'Each metric lap by lap, a bar a lap: the reps told from the rests between them and a trend over the reps. A lap’s mean, or its end, the last 30 seconds, where the heart rate of a rep says the most; and how far the heart rate fell in the first minute of each rest.'],
        ['Segments', 'A route you run often, the laps of a workout, or a rule you write, such as the fastest 5 minutes with the heart rate above 160. The app finds every occurrence in your runs, and a workout of your library finds the runs done as it, rep by rep.'],
        ['Change over time', 'A metric on one segment across months, each effort, run, week or month a point, with a fitted trend and the variation about it; point at the trend for its change a month.'],
        ['Series', 'The same segment split into series by shoes, heart rate sensor, watch or your own tags, shown over time, as a distribution (a histogram, or a heatmap of two metrics) or as one metric against another.'],
        ['Pivot of your training', 'Rows and columns you set, each a hierarchy: weeks, months and years, workout types, shoes or your own tags. The values are what you choose and how they add up: the weekly load, the mean heart rate of a month, the mean weight and its change, the fitness at the end of each month, the critical pace and power week by week. Groups fold with their subtotals, and the values you pick are charted together over time, each on its own scale, as lines, areas, bars or points, or the parts of a sum as a pie.'],
        ['Export', 'Every segment with its metrics and context as CSV.'],
      ],
      shots: [
        ['run', 'A run in IsoStride: pace, heart rate, cadence and ground contact time of an interval session on one chart, with the laps and the map beside it.', 'A run: an interval session of 5 × 1 km, four metrics on one chart, the laps and the route.'],
        ['laps', 'The laps of the same session one by one: a bar a lap in each metric’s band, the 1 km reps in colour and the jogs between them grey, the heart rate at the end of each rep with its trend over the reps and its fall in the minute after each.', 'Laps one by one: the heart rate at the end of each rep, its trend and its fall in each rest.'],
        ['trend', 'The Comparisons screen, Over time: the pace, heart rate and ground contact time of every 1 km repetition over two years, with the trend lines and the variation about them.', 'A segment over time: every 1 km repetition over two years, with its trend.'],
        ['ab', 'The Distribution view of Comparisons: the ground contact time of the 1 km repetitions in three pairs of shoes, their histograms side by side with their means.', 'Distribution: the same repetitions in three pairs of shoes, side by side.'],
        ['analysis', 'The Statistics screen: a pivot of the training by year and month, with the distance, load and pace of each month beside its critical pace, critical power and VDOT, each year a subtotal that folds, and the critical pace and critical power charted together month by month above, each on its own scale.', 'Statistics: your training as a pivot, by year and month, beside the critical pace and power.'],
      ],
    },
    motion: {
      h2: 'Running technique',
      lead: 'Film yourself from the side with a phone, and the Motion screen measures how you run. Neural networks find your body in every frame, on your own computer: the video is not uploaded.',
      rows: [
        ['What it measures', 'Cadence, contact and flight time, vertical oscillation, the lean of the trunk, the angles of knee, hip and ankle, where the foot lands and with which part, and how much the pelvis slows down at each landing.'],
        ['Frame by frame', 'The video plays with the skeleton on it and steps from landing to landing. A ruler measures any angle, distance or time by hand, and the metrics export as CSV.'],
        ['Score and advice', 'Each area of the technique is scored against set ranges, with what works and what to work on. Where the video does not show enough, such as from the front or in slow motion, the score is partial and says so.'],
        ['A sensor of your run', 'Tied to the run it was filmed on, a video is one more sensor beside your watch: its cadence, contact time, trunk lean and the rest stand on the run’s chart at the seconds of the recording, and can be compared across runs.'],
      ],
      shots: [
        ['motion', 'The Motion screen: a video of a sample runner stopped at a landing, the skeleton and the angles of the joints drawn on it, the landings of each foot on the timeline, a score of the technique by its areas, and below cadence, contact and flight time.', 'Motion: a video stopped at a landing, with the skeleton, the angles and the score. The runner is a picture generated by AI, not a real person: the app found the skeleton and the angles in it, the other figures are sample data.'],
      ],
    },
    models: {
      h2: 'Fitness models',
      lead: 'The models are published ones, not IsoStride’s own. Each one names its method, shows the inputs it used, and says which of its assumptions your data meets and which it does not.',
      what: 'What',
      method: 'Method',
      rows: MODEL_ROWS_EN,
      shots: [
        ['critical', 'The Fitness screen: critical speed and critical power over two years, fitted to the best efforts.', 'Critical speed and D′, critical power and W′, fitted to the best efforts of the last 90 days.'],
        ['form', 'The Fitness screen: daily load, fitness, fatigue and form over time.', 'Fitness, fatigue and form from the load of every run.'],
        ['curve', 'The Fitness screen: the pace curve of the last 90 days, the best of each length on it and the model fitted to them.', 'The curve of your bests, fitted as their envelope by the model chosen in Settings.'],
        ['whatif', 'The Fitness screen, What if: the pace curve now and with a 20-minute effort that did not happen, and what the models say before and after.', 'What if: an effort that did not happen, and what it would change in the curve, the predictions and VDOT.'],
      ],
    },
    log: {
      h2: 'Training log',
      lead: 'Analysis comes first; the log is what it rests on. Whatever a run’s models and zones use was measured on some day, and it holds until you measure it again.',
      rows: [
        ['Calendar', 'Runs week by week, with each week’s distance, time and load. A list you can search, sort and tag with workout type, shoes and notes.'],
        ['Measurements', 'Resting and maximum heart rate, lactate and aerobic threshold heart rates, threshold pace, critical power, VO2max from a lab or a field test, body weight. Each on the day you measured it, with a note on how.'],
        ['Zones that move with you', 'Heart rate, pace and power zones are measurements too: fixed boundaries, or a percentage of your maximum heart rate, heart rate reserve, LTHR, threshold pace or critical power, so they shift when those do. Zones that do not depend on fitness, such as cadence or ground contact time, you set once.'],
        ['History stays intact', 'An old run is computed with the values from its own day: its load, its zones, its VO2max. Measuring today does not rewrite last year.'],
        ['Planner', 'Workouts built step by step as on COROS Training Hub, put on days of the calendar, and plans of weeks applied to it, with the load and form ahead. A run done as a planned workout names each lap by its step and says whether it held the intensity asked.'],
      ],
      shots: [
        ['log', 'The Log of IsoStride: a calendar of weeks, a run a tile, and between the runs the measurements on their days: a resting heart rate, a lab test with VO2max and the threshold heart rates.', 'The Log: runs and measurements in one calendar.'],
        ['measure', 'A day of the Log opened: the lab test measured that day, the tiles of what can be measured, each with the value held that day, and the form of a new VO2max.', 'A day in the Log: what was measured, and a new measurement.'],
        ['workouts', 'The Workouts screen: the library at the left, intervals of 5 × 1 km open in the editor at the right with their steps, a bar of each step by its effort, and the time, distance and load they come to.', 'Workouts: built step by step, with what they come to.'],
      ],
    },
    open: {
      h2: 'An open platform',
      lead: 'IsoStride is meant to be built on. The code is open, and the models and analyses are ordinary TypeScript modules with tests, not a closed engine. If a model you use is missing, or you want to analyse your data in a way the app does not, you can add it.',
      rows: [
        ['Your own model', <>The performance models are in <code>packages/core/load</code> and <code>packages/core/curve</code>. A new one is added the same way: it states its inputs and assumptions, and gets its view on the Performance screen.</>],
        ['Your own analysis', <>The series, trends and their statistics are in <code>packages/core/compare</code> and <code>packages/core/stats</code>; the rules that find segments are in <code>packages/core/blocks</code> and <code>packages/core/detection</code>.</>],
        ['Your own metrics', 'Nothing to write: every numeric field in a FIT file, also from apps on your watch, becomes a metric by itself.'],
      ],
      invite: {
        h3: 'Contributions are welcome',
        text: 'Code or ideas, both help. If you have written a model or an analysis, open a pull request. If you only know what is missing, a model you rely on, a comparison you would like to make, a watch whose files do not read well, describe it in an issue. You do not need to write code to take part.',
        idea: 'Suggest an idea',
        pr: 'Open a pull request',
      },
    },
    start: {
      h2: 'Getting started',
      steps: [
        'Export your runs as FIT files (COROS: Training Hub, Export; Garmin Connect: Export Original) and put them in one folder. With COROS you can skip this: connect your account in the app and it fetches them.',
        <>Open {APP} on a computer. In Chrome, Edge or Opera it works on a folder on your disk; Safari and Firefox cannot give a web page a folder, so there it keeps your runs in the browser.</>,
        <>Choose the folder (in Safari or Firefox, add your FIT files): the runs are imported by themselves, and so is every new file you add. To run the app yourself, clone the {REPO('repository')} and run <code>npm install</code>, then <code>npm run dev</code>.</>,
      ],
    },
    foot: { source: <>{GH} (MIT)</>, notes: 'release notes', powered: 'Powered by' },
  },

  pl: {
    title: 'IsoStride · otwarta platforma do analizy treningu biegowego',
    description: 'IsoStride analizuje Twoje bieganie: każdą metrykę z plików FIT z zegarka, technikę z nagrania, modele wydolności z literatury, a do tego prowadzi dziennik biegów i pomiarów. Otwarty kod, działa w przeglądarce, bez konta i bez chmury: dane zostają na Twoim komputerze.',
    ogAlt: 'Pulpit IsoStride na danych demonstracyjnych',
    home: 'IsoStride, strona główna',
    sections: 'Sekcje',
    nav: [['why', 'Dlaczego'], ['local', 'Dane u Ciebie'], ['metrics', 'Metryki'], ['motion', 'Technika'], ['models', 'Modele'], ['log', 'Dziennik'], ['open', 'Otwarty kod']],
    openApp: 'Otwórz aplikację',
    demo: {
      cta: 'Wypróbuj demo',
      note: 'Demo otwiera aplikację na dwóch latach treningu przykładowego biegacza, wygenerowanych w Twojej przeglądarce. Nie potrzebujesz plików i niczego nie instalujesz.',
      inCaption: 'Otwórz demo',
    },
    source: 'Kod na GitHubie',
    other: { name: 'English', short: 'EN' },
    hero: {
      h1: 'IsoStride: otwarta platforma do analizy treningu biegowego.',
      lead: 'Czyta pliki FIT z zegarka, mierzy technikę biegu z nagrania wideo i analizuje wszystko w przeglądarce: każdą metrykę, ten sam odcinek na przestrzeni miesięcy, modele Twojej wydolności, z dziennikiem biegów i pomiarów. Bez konta i bez chmury: dane zostają na Twoim komputerze.',
      facts: <>Bezpłatnie, licencja MIT · {GH_PL} · Chrome, Edge, Opera, Safari lub Firefox na komputerze</>,
    },
    heroShot: {
      alt: 'Pulpit IsoStride: kilometry z tego tygodnia, forma, ostatni bieg, sprawność i zmęczenie, prędkość krytyczna i ostatnie biegi.',
      caption: 'Pulpit. Zrzuty na tej stronie pokazują dane demonstracyjne. Kliknij zrzut, żeby go powiększyć.',
    },
    openFull: 'Powiększ.',
    why: {
      h2: 'Dlaczego IsoStride',
      paragraphs: [
        'Większość aplikacji biegowych to dzienniki treningowe. Zapisują, co zrobiłeś: kalendarz, kilometry w tygodniu, plan. Z samymi danymi niewiele jednak pozwalają zrobić.',
        'Narzędzia do głębszej analizy to zwykle zamknięte serwisy. Wysyłasz do nich swoje biegi, nie wiesz, jak liczone są wyniki, i nie dodasz własnego modelu. Otwartych narzędzi tego typu dla biegaczy właściwie nie ma.',
        'IsoStride zaczyna od drugiej strony. Obejrzysz w nim każdą metrykę zapisaną w pliku, prześledzisz ten sam odcinek na przestrzeni miesięcy, porównasz jedną grupę wysiłków z inną, zmierzysz technikę na nagraniu wideo i policzysz modele wydolności na własnej historii. Kod jest otwarty, a dane zostają na Twoim dysku.',
        'Dziennik też jest, bo analiza go potrzebuje. Biegi masz w kalendarzu, a obok nich to, co mierzysz u siebie: tętno spoczynkowe, progi, VO2max z laboratorium. Wartość liczy się od dnia pomiaru, więc stary bieg nadal jest analizowany tym, co było prawdą wtedy. Jest też planer treningów i planów tygodniowych, zgodny z COROS; nie ma feedu ani udostępniania. Biegi trafiają tu jako pliki FIT: wyeksportowane ręcznie albo pobrane z konta COROS.',
      ],
    },
    local: {
      h2: 'Dane zostają u Ciebie',
      lead: 'Biegi to dane o zdrowiu, a przy okazji mapa miejsc, w których mieszkasz i trenujesz. Dlatego IsoStride nigdzie ich nie wysyła.',
      qa: [
        ['Gdzie są moje dane?', 'W Chrome, Edge i Operze: w folderze, który sam wskażesz na dysku. IsoStride czyta z niego pliki FIT, a wyniki zapisuje obok, w podfolderze .isostride/, jako zwykłe pliki JSON. Możesz je otworzyć, skopiować albo usunąć. Safari i Firefox nie otwierają folderów, więc tam dodane pliki FIT są kopiowane do magazynu przeglądarki na tym komputerze: wyczyszczenie danych witryny w przeglądarce je usuwa. Aplikacja zawsze pokazuje, gdzie są Twoje dane.'],
        ['Czy coś trafia na serwer?', 'Nie. Nie ma serwera ani kont. Aplikacja to statyczna strona, a pliki czyta Twoja przeglądarka i nigdzie ich nie wysyła. Internetu potrzebuje tylko podkład mapy, domyślnie wyłączony, ekran Motion, który przed pierwszą analizą nagrania raz pobiera sieci neuronowe z adresu aplikacji (około 470 MB), i COROS, jeśli go połączysz. Wtedy przeglądarka łączy się bezpośrednio z COROS i pobiera z niego Twoje biegi.'],
        ['Jak mogę to sprawdzić?', 'Cały kod, razem z testami, jest na GitHubie. Możesz go przejrzeć, zbudować i uruchomić u siebie.'],
        ['Jakie zegarki są obsługiwane?', 'Każdy, który eksportuje pliki FIT. Aplikację testujemy na plikach z COROS i Garmina; pliki z Suunto, Wahoo czy Polara też powinny się wczytać. Jeśli któryś nie zadziała, zgłoś to na GitHubie i dołącz plik.'],
        ['Czy biegi mogą przyjść prosto z COROS?', 'Tak. Na ekranie Dane, w sekcji Integracje, połącz swoje konto COROS. Logujesz się na stronie samego COROS, a IsoStride pobiera pliki FIT Twoich biegów do folderu: najpierw z ostatnich 30 dni, potem przy każdym pobraniu to, co nowe. Logowanie zostaje w przeglądarce, a pliki trafiają z COROS prosto na Twój dysk. COROS daje 50 plików dziennie, więc dłuższa historia spłynie w kilka dni. Kalendarz, treningi i plany z COROS możesz też zaimportować do planera, a to, co zaplanujesz tutaj, wysłać z powrotem do COROS i na zegarek.'],
      ],
    },
    diagram: {
      label: 'Schemat: zegarek eksportuje pliki FIT do wybranego folderu. IsoStride działa w przeglądarce, czyta te pliki i zapisuje wyniki z powrotem w folderze. Wszystko dzieje się na Twoim komputerze: nie ma serwera ani konta.',
      computer: 'Twój komputer', watch: 'Zegarek', exports: 'eksportuje pliki FIT', folder: 'Wybrany folder', folderHolds: 'pliki FIT i .isostride/',
      reads: 'czyta', writes: 'zapisuje', browser: 'Przeglądarka', runsHere: 'tu działa IsoStride', nothing: 'Nic nie jest wysyłane', noServer: 'bez serwera i bez konta',
    },
    metrics: {
      h2: 'Analiza metryk',
      lead: 'Metryką jest każde pole liczbowe w pliku: tempo, tętno, kadencja, czas kontaktu z podłożem, oscylacja pionowa, długość kroku, moc i wszystko inne, co zapisuje Twój zegarek albo zainstalowane na nim aplikacje, na przykład Form Power z COROS, balans czasu kontaktu z Garmina czy pola Stryda.',
      rows: [
        ['Pojedynczy bieg', 'Do czterech metryk na jednym wykresie, razem z Twoimi strefami, okrążeniami i mapą. Zaznacz fragment biegu w czasie albo po wartościach, na przykład tętno między 150 a 160, i zobacz jego statystyki; albo rozkład metryki w biegu i zależność jednej metryki od drugiej.'],
        ['Okrążenia po kolei', 'Każda metryka okrążenie po okrążeniu, słupek na okrążenie: powtórzenia oddzielone od przerw i trend z powtórzenia na powtórzenie. Średnia okrążenia albo jego koniec, ostatnie 30 sekund, w których tętno mówi o powtórzeniu najwięcej; i o ile tętno spadło w pierwszej minucie każdej przerwy.'],
        ['Segmenty', 'Trasa, którą często biegasz, okrążenia z treningu albo własna reguła, na przykład najszybsze 5 minut przy tętnie powyżej 160. Aplikacja sama znajdzie wszystkie takie fragmenty w Twoich biegach, a trening z Twojej biblioteki znajdzie biegi, w których go wykonałeś, odcinek po odcinku.'],
        ['Zmiany w czasie', 'Jedna metryka na jednym segmencie przez wiele miesięcy, punktem każdy wysiłek, bieg, tydzień albo miesiąc: dopasowany trend i rozrzut wokół niego. Najedź na linię trendu, a zobaczysz zmianę na miesiąc.'],
        ['Serie', 'Ten sam segment podzielony na serie według butów, czujnika tętna, zegarka albo Twoich tagów, pokazany w czasie, jako rozkład (histogram albo mapa cieplna dwóch metryk) albo jako zależność jednej metryki od drugiej.'],
        ['Tabela przestawna treningu', 'Wiersze i kolumny ustawiasz sam, każde jako hierarchię: tygodnie, miesiące i lata, rodzaje treningu, buty albo Twoje tagi. Wartości wybierasz razem ze sposobem liczenia: suma obciążenia w tygodniu, średnie tętno w miesiącu, średnia waga i jej zmiana, kondycja na koniec każdego miesiąca, tempo i moc krytyczna tydzień po tygodniu. Grupy zwijają się z sumami częściowymi, a wybrane wartości widać razem na jednym wykresie w czasie, każdą we własnej skali: jako linie, obszary, słupki lub punkty, albo części sumy na wykresie kołowym.'],
        ['Eksport', 'Wszystkie segmenty z metrykami i kontekstem w jednym pliku CSV.'],
      ],
      shots: [
        ['run', 'Bieg w IsoStride: tempo, tętno, kadencja i czas kontaktu z podłożem z treningu interwałowego na jednym wykresie, obok okrążenia i mapa.', 'Bieg: interwały 5 × 1 km. Cztery metryki na jednym wykresie, okrążenia i trasa.'],
        ['laps', 'Okrążenia tego samego treningu po kolei: słupek na okrążenie w paśmie każdej metryki, powtórzenia 1 km w kolorze, a trucht między nimi na szaro; tętno na końcu każdego powtórzenia, jego trend i spadek w minutę po każdym.', 'Okrążenia po kolei: tętno na końcu powtórzeń, jego trend i spadek w każdej przerwie.'],
        ['trend', 'Ekran Porównania, widok W czasie: tempo, tętno i czas kontaktu z podłożem we wszystkich powtórzeniach 1 km z dwóch lat, z liniami trendu i rozrzutem wokół nich.', 'Segment w czasie: wszystkie powtórzenia 1 km z dwóch lat, z trendem.'],
        ['ab', 'Widok Rozkład w Porównaniach: czas kontaktu z podłożem w powtórzeniach 1 km w trzech parach butów, ich histogramy obok siebie ze średnimi.', 'Rozkład: te same powtórzenia w trzech parach butów, obok siebie.'],
        ['analysis', 'Ekran Statystyki: tabela przestawna treningu według roku i miesiąca, z dystansem, obciążeniem i tempem każdego miesiąca obok tempa krytycznego, mocy krytycznej i VDOT, każdy rok jako zwijana suma częściowa, a nad nią tempo i moc krytyczna razem, miesiąc po miesiącu, każda we własnej skali.', 'Statystyki: trening jako tabela przestawna, według roku i miesiąca, obok tempa i mocy krytycznej.'],
      ],
    },
    motion: {
      h2: 'Technika biegu',
      lead: 'Nagraj się z boku telefonem, a ekran Motion zmierzy, jak biegniesz. Sieci neuronowe znajdują Twoje ciało w każdej klatce na Twoim komputerze: nagranie nie jest nigdzie wysyłane.',
      rows: [
        ['Co mierzy', 'Kadencję, czas kontaktu i lotu, oscylację pionową, pochylenie tułowia, kąty w kolanie, biodrze i kostce, miejsce lądowania stopy i to, którą częścią ląduje, oraz to, jak mocno miednica zwalnia przy każdym lądowaniu.'],
        ['Klatka po klatce', 'Nagranie odtwarza się ze szkieletem i przeskakuje od lądowania do lądowania. Miarką zmierzysz ręcznie dowolny kąt, odległość albo czas, a metryki wyeksportujesz do CSV.'],
        ['Ocena i wskazówki', 'Każdy obszar techniki jest oceniany według ustalonych zakresów: co działa i nad czym pracować. Gdy nagranie pokazuje za mało, na przykład z przodu albo w zwolnionym tempie, ocena jest częściowa i aplikacja o tym mówi.'],
        ['Czujnik Twojego biegu', 'Przypisane do biegu nagranie to jeszcze jeden czujnik obok zegarka: jego kadencja, czas kontaktu, pochylenie tułowia i reszta są na wykresie biegu w sekundach nagrania i można je porównywać między biegami.'],
      ],
      shots: [
        ['motion', 'Ekran Motion: nagranie przykładowego biegacza zatrzymane przy lądowaniu, na nim szkielet i kąty w stawach, lądowania każdej stopy na osi czasu, ocena techniki według obszarów, a niżej kadencja, czas kontaktu i lotu.', 'Motion: nagranie zatrzymane przy lądowaniu, ze szkieletem, kątami i oceną. Biegacz to obraz wygenerowany przez AI, nie prawdziwa osoba: szkielet i kąty znalazła na nim aplikacja, pozostałe liczby to dane przykładowe.'],
      ],
    },
    models: {
      h2: 'Modele kondycji',
      lead: 'IsoStride nie wymyśla własnych wzorów, tylko korzysta z modeli opisanych w literaturze. Każdy podaje swoją metodę, pokazuje, z jakich danych korzysta, i mówi wprost, które założenia Twoje dane spełniają, a które nie.',
      what: 'Co liczy',
      method: 'Metoda',
      rows: [
        ['Obciążenie treningowe', 'TRIMP Banistera (1991), TRIMP Edwardsa (1993), rTSS, TSS z mocy'],
        ['Sprawność, zmęczenie i forma', 'Model impuls–odpowiedź Banistera (CTL, ATL, TSB), także dopasowany do Twoich wyników'],
        ['Prędkość krytyczna i D′, moc krytyczna i W′', 'Monod i Scherrer (1965)'],
        ['Prognozy czasów na zawodach', 'Wzór potęgowy Riegla (1981) albo cała krzywa, opisana niżej'],
        ['Cała krzywa, od sprintu do dwóch godzin', 'Péronnet i Thibault (1989) dla tempa, model omni-domain Puchowicza, Bakera i Clarke’a (2020) dla mocy; wybierasz go w Ustawieniach zamiast Riegla i prędkości krytycznej'],
        ['Jak dopasowane są krzywe', 'Do Twoich najlepszych wysiłków jako ich obwiednia: żaden najlepszy wynik nie leży nad krzywą, a spokojne biegi pod nią nie ściągają jej w dół'],
        ['Co jeśli', 'Wysiłek albo tygodnie obciążenia, których nie było, przeliczone tymi samymi modelami: krzywa, prognozy i forma obok prawdziwych'],
        ['VO2max', 'Z tętna oraz VDOT według Danielsa i Gilberta (1979)'],
        ['Rozkład intensywności', 'Czas w niskiej, umiarkowanej i wysokiej intensywności według Seilera: poniżej 82 %, 82–87 % i powyżej 87 % tętna maksymalnego'],
        ['Wydolność tlenowa', 'Współczynnik efektywności i dryf tętna względem tempa (decoupling)'],
      ],
      shots: [
        ['critical', 'Ekran Kondycja: prędkość i moc krytyczna na przestrzeni dwóch lat, dopasowane do najlepszych wysiłków.', 'Prędkość krytyczna i D′ oraz moc krytyczna i W′, dopasowane do najlepszych wysiłków z ostatnich 90 dni.'],
        ['form', 'Ekran Kondycja: dzienne obciążenie, sprawność, zmęczenie i forma w czasie.', 'Sprawność, zmęczenie i forma liczone z obciążenia każdego biegu.'],
        ['curve', 'Ekran Kondycja: krzywa tempa z ostatnich 90 dni, najlepszy wynik każdej długości na niej i dopasowany do nich model.', 'Krzywa Twoich najlepszych wyników, dopasowana jako ich obwiednia modelem wybranym w Ustawieniach.'],
        ['whatif', 'Ekran Kondycja, Co jeśli: krzywa tempa teraz i z 20-minutowym wysiłkiem, którego nie było, oraz co modele mówią przed i po.', 'Co jeśli: wysiłek, którego nie było, i co zmieniłby w krzywej, prognozach i VDOT.'],
      ],
    },
    log: {
      h2: 'Dziennik treningowy',
      lead: 'Najpierw analiza; dziennik to jej podstawa. To, z czego korzystają modele i strefy biegu, zostało zmierzone któregoś dnia i obowiązuje do następnego pomiaru.',
      rows: [
        ['Kalendarz', 'Biegi tydzień po tygodniu, z dystansem, czasem i obciążeniem każdego tygodnia. Lista, którą przeszukasz, posortujesz i opiszesz: typ treningu, buty, notatki.'],
        ['Pomiary', 'Tętno spoczynkowe i maksymalne, tętno progu mleczanowego i tlenowego, tempo progowe, moc krytyczna, VO2max z laboratorium albo testu w terenie, masa ciała. Każdy z datą pomiaru i notatką, jak go zrobiono.'],
        ['Strefy, które zmieniają się razem z Tobą', 'Strefy tętna, tempa i mocy to też pomiary: stałe granice albo procent tętna maksymalnego, rezerwy tętna, LTHR, tempa progowego czy mocy krytycznej, więc przesuwają się razem z nimi. Strefy niezależne od formy, jak kadencja czy czas kontaktu z podłożem, ustawiasz raz.'],
        ['Historia zostaje nietknięta', 'Stary bieg jest liczony wartościami ze swojego dnia: jego obciążeniem, strefami, VO2max. Dzisiejszy pomiar nie przepisuje zeszłego roku.'],
        ['Planer', 'Treningi budowane krok po kroku jak w COROS Training Hub, wstawiane na dni kalendarza, i plany tygodniowe nakładane na kalendarz, z obciążeniem i formą na przyszłość. Bieg wykonany jako zaplanowany trening nazywa każde okrążenie jego krokiem i mówi, czy trafiłeś w zadaną intensywność.'],
      ],
      shots: [
        ['log', 'Dziennik IsoStride: kalendarz tygodni, bieg jako kafelek, a między biegami pomiary w swoich dniach: tętno spoczynkowe, test laboratoryjny z VO2max i tętnami progowymi.', 'Dziennik: biegi i pomiary w jednym kalendarzu.'],
        ['measure', 'Otwarty dzień w Dzienniku: pomiary z testu laboratoryjnego z tego dnia, kafelki z tym, co można zmierzyć, każdy z wartością z tego dnia, i formularz nowego pomiaru VO2max.', 'Dzień w Dzienniku: co zmierzono, i nowy pomiar.'],
        ['workouts', 'Ekran Treningi: biblioteka po lewej, interwały 5 × 1 km otwarte w edytorze po prawej z krokami, paskiem każdego kroku według wysiłku oraz czasem, dystansem i obciążeniem, jakie dają.', 'Treningi: budowane krok po kroku, z tym, co dają.'],
      ],
    },
    open: {
      h2: 'Otwarty kod, otwarta platforma',
      lead: 'IsoStride jest pomyślane jako baza do rozbudowy. Kod jest otwarty, a modele i analizy to zwykłe moduły w TypeScripcie z testami, nie zamknięta czarna skrzynka. Brakuje modelu, z którego korzystasz, albo chcesz spojrzeć na dane po swojemu? Możesz to dopisać.',
      rows: [
        ['Własny model', <>Modele wydolności są w <code>packages/core/load</code> i <code>packages/core/curve</code>. Nowy dodaje się tak samo: opisuje swoje dane wejściowe i założenia, a na ekranie Kondycja dostaje własny widok.</>],
        ['Własna analiza', <>Serie, trendy i statystyka są w <code>packages/core/compare</code> i <code>packages/core/stats</code>, a reguły wyszukujące segmenty w <code>packages/core/blocks</code> i <code>packages/core/detection</code>.</>],
        ['Własne metryki', 'Tu nie trzeba nic pisać: każde pole liczbowe z pliku FIT, także z aplikacji na zegarku, samo staje się metryką.'],
      ],
      invite: {
        h3: 'Każda pomoc się przyda',
        text: 'Liczy się zarówno kod, jak i pomysły. Masz gotowy model albo analizę? Otwórz pull request. Wiesz tylko, czego brakuje: modelu, z którego korzystasz, porównania, które chcesz zrobić, albo zegarka, którego pliki się nie wczytują? Opisz to w zgłoszeniu na GitHubie. Nie musisz programować, żeby pomóc.',
        idea: 'Zgłoś pomysł',
        pr: 'Otwórz pull request',
      },
    },
    start: {
      h2: 'Jak zacząć',
      steps: [
        'Wyeksportuj biegi jako pliki FIT (COROS: Training Hub → Export; Garmin Connect: Export Original) i zapisz je w jednym folderze. Z COROS możesz ten krok pominąć: połącz konto w aplikacji, a ona sama je pobierze.',
        <>Otwórz {APP} na komputerze. W Chrome, Edge i Operze aplikacja pracuje na folderze na dysku; Safari i Firefox nie dają stronom dostępu do folderów, więc tam trzyma biegi w przeglądarce.</>,
        <>Wskaż folder (w Safari lub Firefoksie dodaj pliki FIT): biegi zaimportują się same, tak jak każdy nowy plik, który do niego dodasz. Jeśli wolisz uruchomić aplikację u siebie, sklonuj {REPO('repozytorium')} i wpisz <code>npm install</code>, a potem <code>npm run dev</code>.</>,
      ],
    },
    foot: { source: <>{GH_PL} (MIT)</>, notes: 'informacje o wydaniu', powered: 'Napędzane przez' },
  },
};

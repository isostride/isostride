import { DAILY_SHOES_WEEKS, RACES, SHOES_FROM, STRAP_FROM, firstDay, isoDay, mondayOf, storyWeek, type PlannedRun, type ShoeId } from './plan';
import { HR_MAX, HR_REST, STORY_WEEKS } from './runner';
import { demoPlanner } from './planner';
import { WORDS, type DemoLang } from './words';

/**
 * What the demo runner would have entered in the app, as the files of the folder's user/ hold it: the
 * gear with its dates, the tags of each run, the zones and the load model, a few segments, saved
 * analyses, the Dashboard's tiles and the planner. Plain objects in the shapes those files have (core/gear,
 * core/settings, core/blocks, core/compare, core/dashboard read them); the tests read them back through
 * those parts.
 */

/** The version of the demo's data: a folder made by another is made again. */
export const DEMO_VERSION = 5;
/** A demo opened again this many days after it was made is made again, ending today; before that, the days since are added to it. */
export const DEMO_KEPT_DAYS = 56;

/** user/demo.json: what marks a folder as the demo, and the day its story is anchored on. */
export interface DemoFile {
  version: number;
  /** the local calendar day the demo was made (counted from 1 Jan 1970): the last week of the story is its week */
  anchor: number;
  lang: DemoLang;
  /** every run of the story up to the day it was last opened is in the folder */
  complete?: boolean;
  /** runs were imported whose segments are still to be found (the earlier history is made in parts, its segments found once at its end) */
  segmentsPending?: boolean;
}

interface GearEntry { id: string; name: string; type: 'shoes' | 'hrSensor'; from: string; to: string | null }

/** The pairs of everyday shoes of the story, one after another. */
const dailyPairs = (weeks: number) => Math.ceil(weeks / DAILY_SHOES_WEEKS);
const dailyShoes = (week: number): ShoeId => `g-daily-${Math.min(dailyPairs(STORY_WEEKS), Math.floor(Math.max(0, week) / DAILY_SHOES_WEEKS) + 1)}`;

/** The gear of the demo runner: the everyday shoes in turn, the pairs for sessions and races, the chest strap. */
export function demoGear(anchor: number, lang: DemoLang): GearEntry[] {
  const w = WORDS[lang].gear;
  const day = (week: number) => isoDay(mondayOf(week, anchor));
  const pairs = dailyPairs(STORY_WEEKS);
  const gear: GearEntry[] = Array.from({ length: pairs }, (_, i) => ({
    id: `g-daily-${i + 1}`, name: w.daily(i + 4), type: 'shoes', from: day(i * DAILY_SHOES_WEEKS), to: i === pairs - 1 ? null : isoDay(mondayOf((i + 1) * DAILY_SHOES_WEEKS, anchor) - 1),
  }));
  gear.push(
    { id: 'g-tempo-1', name: w.tempo(1), type: 'shoes', from: day(0), to: isoDay(mondayOf(SHOES_FROM.tempo2, anchor) - 1) },
    { id: 'g-tempo-2', name: w.tempo(2), type: 'shoes', from: day(SHOES_FROM.tempo2), to: null },
    { id: 'g-tempo-3', name: w.tempo(3), type: 'shoes', from: day(SHOES_FROM.tempo3), to: null },
    { id: 'g-race', name: w.race, type: 'shoes', from: isoDay(mondayOf(SHOES_FROM.race, anchor) + RACES[SHOES_FROM.race].day), to: null },
    { id: 'g-strap', name: w.strap, type: 'hrSensor', from: day(STRAP_FROM), to: null },
  );
  return gear;
}

/** The shoes the app gives a day by the gear's dates (core/gear: the pair that started last among those in use). */
function shoesByDate(gear: GearEntry[], day: string): string | null {
  const covering = gear.filter((g) => g.type === 'shoes' && g.from <= day && (g.to === null || day <= g.to)).sort((a, b) => b.from.localeCompare(a.from));
  return covering[0]?.id ?? null;
}

interface Tag { title?: string; workoutType?: string; techniqueCue?: string; shoesOverride?: string; note?: string }

/** The tags of the runs given, by run id: the workout type, the title, the note, the cue, and the shoes where the dates give another pair. */
export function demoTags(runs: PlannedRun[], anchor: number, lang: DemoLang): Record<string, Tag> {
  const w = WORDS[lang];
  const gear = demoGear(anchor, lang);
  const tags: Record<string, Tag> = {};
  for (const run of runs) {
    const worn = run.shoes ?? dailyShoes(storyWeek(run.day, anchor));
    tags[run.id] = {
      workoutType: w.types[run.kind],
      ...(run.title ? { title: run.title } : {}),
      ...(run.note ? { note: run.note } : {}),
      ...(run.cue ? { techniqueCue: w.cue } : {}),
      ...(worn !== shoesByDate(gear, isoDay(run.day)) ? { shoesOverride: worn } : {}),
    };
  }
  return tags;
}

const NO_FILTER = { dateFrom: null, dateTo: null, title: '', workoutTypes: [] as string[], techniqueCues: [], shoes: [], heartRateSources: [], devices: [], lapsMin: null, lapsMax: null };
const NO_CONDITIONS = { paceMin: null, paceMax: null, hrMin: null, hrMax: null, distanceMin: null, distanceMax: null, durationMin: null, durationMax: null, alwaysHrMin: null, alwaysHrMax: null, alwaysPaceMin: null, alwaysPaceMax: null, start: 'any' };
const TOLERANCES = { paceMin: null, paceMax: null, gradeMax: 0.04, routeShare: 0.9, routeRadius: 30, cvMax: 0.15, effortBeforeMax: null, hrSkip: null, start: 'any' };

/**
 * The files of user/ of a new demo folder, by their path under it: everything but the runs' tags, which
 * are added as the runs are (demoTags).
 */
export function demoUserFiles(anchor: number, lang: DemoLang, now: Date): Record<string, unknown> {
  const w = WORDS[lang];
  const created = `${isoDay(firstDay(anchor))}T12:00:00.000Z`;
  const block = (id: string, name: string, shape: unknown, extra: { runs?: object; pick?: string; tolerances?: object } = {}) => ({
    id, name, origin: 'manual', status: 'active', createdAt: created,
    params: { type: 'rule', runs: { ...NO_FILTER, ...extra.runs }, shape, conditions: { ...NO_CONDITIONS }, pick: extra.pick ?? 'all', stat: 'avg' },
    tolerances: { ...TOLERANCES, ...extra.tolerances },
  });
  const saved = now.toISOString();
  return {
    'demo.json': { version: DEMO_VERSION, anchor, lang } satisfies DemoFile,
    'gear.json': { gear: demoGear(anchor, lang) },
    'settings.json': {
      schemaVersion: 1,
      zones: { heartRate: [114, 133, 152, 171], speed: [252, 222, 207, 193], cadence: [165, 175, 185], power: [258, 291, 323, 371], groundContactTime: [200, 215, 230, 245], verticalOscillation: [78, 84, 90, 96] },
      performance: { load: 'trimpBanister', curve: 'riegel', restHr: HR_REST, maxHr: HR_MAX, sex: 'male', thresholdPace: null, thresholdPower: null, fitnessDays: 42, fatigueDays: 7, confirmed: true, thresholds: {} },
      // The runner's measurements and changes (core/settings/measurements): the resting heart rate falling with the form, the maximum
      // from a test, the zones set anew a year in; the latest of each give the values above.
      measurements: [
        { day: isoDay(firstDay(anchor)), kind: 'restHr', value: HR_REST + 5 },
        { day: isoDay(firstDay(anchor)), kind: 'zones', metric: 'heartRate', value: [112, 130, 149, 168] },
        { day: isoDay(firstDay(anchor)), kind: 'zones', metric: 'speed', value: [258, 228, 212, 198] },
        { day: isoDay(firstDay(anchor)), kind: 'zones', metric: 'power', value: [258, 291, 323, 371] },
        { day: isoDay(mondayOf(26, anchor) + 5), kind: 'restHr', value: HR_REST + 3, note: w.measured.restMorning },
        { day: isoDay(mondayOf(40, anchor) + 2), kind: 'maxHr', value: HR_MAX, note: w.measured.maxTest },
        // A lab test: the VO2max and the heart rates of the thresholds; the weight now and then.
        { day: isoDay(mondayOf(44, anchor) + 1), kind: 'vo2max', value: 54.5, note: w.measured.lab },
        { day: isoDay(mondayOf(44, anchor) + 1), kind: 'lthr', value: HR_MAX - 17, note: w.measured.lab },
        { day: isoDay(mondayOf(44, anchor) + 1), kind: 'aerobicHr', value: HR_MAX - 38, note: w.measured.lab },
        { day: isoDay(firstDay(anchor)), kind: 'weight', value: 72.4 },
        { day: isoDay(mondayOf(60, anchor) + 6), kind: 'weight', value: 70.8 },
        { day: isoDay(mondayOf(92, anchor) + 1), kind: 'vo2max', value: 57, note: w.measured.lab },
        // From then on the heart rate zones as shares of the maximum (60/70/80/90 %): with the maximum of 190, 114, 133, 152, 171.
        { day: isoDay(mondayOf(52, anchor)), kind: 'zones', metric: 'heartRate', value: { of: 'maxHr', shares: [60, 70, 80, 90] } },
        { day: isoDay(mondayOf(52, anchor)), kind: 'zones', metric: 'speed', value: [252, 222, 207, 193] },
        { day: isoDay(mondayOf(78, anchor) + 5), kind: 'restHr', value: HR_REST + 1, note: w.measured.restMorning },
        { day: isoDay(mondayOf(STORY_WEEKS - 6, anchor) + 5), kind: 'restHr', value: HR_REST, note: w.measured.restMorning },
      ],
    },
    'block-definitions.json': { definitions: [
      block('b-demo-10min', w.blocks.tenMinutes, { type: 'fastest', kind: 'time', target: 600, effort: true }, { pick: 'best', tolerances: { hrSkip: 300 } }),
      block('b-demo-1km', w.blocks.kilometres, { type: 'lap', planned: { kind: 'distance', target: 1000, tolerance: 0.03 } }, { runs: { workoutTypes: [w.types.intervals] } }),
      block('b-demo-easy', w.blocks.easy, { type: 'run' }, { runs: { workoutTypes: [w.types.easy] } }),
      block('b-demo-long', w.blocks.long, { type: 'run' }, { runs: { workoutTypes: [w.types.long] } }),
    ] },
    // The saved analyses, one for each of Compare's views and its series by shoes, each with what it is for; the shoes' and the
    // pace-against-heart-rate ones under the ids of the suggestions they are, so those are not offered again beside them.
    'analyses.json': { analyses: ([
      ['an-demo-1km', 'kilometres', { items: 'b:b-demo-1km:0', m: 'speed,heartRate,groundContactTime', views: 'time,dist' }],
      ['an-s-shoes', 'shoes', { items: 'b:b-demo-1km:0', v: 'dist', dx: 'groundContactTime', m: 'groundContactTime,speed', series: 'shoes', si: 'b-demo-1km', views: 'time,dist' }],
      ['an-demo-easy', 'easy', { items: 'b:b-demo-easy:0', m: 'heartRate,efficiency', agg: 'month', views: 'time' }],
      ['an-s-pace-hr', 'paceHr', { items: 'b:b-demo-easy:0', v: 'rel', rx: 'heartRate', ry: 'speed', m: 'speed', views: 'rel' }],
      ['an-demo-long', 'long', { items: 'b:b-demo-long:0', v: 'dist', dx: 'speed', dy: 'heartRate', m: 'speed,heartRate', views: 'dist,rel' }],
    ] as const).map(([id, key, link]) => ({ id, name: w.analyses[key].name, description: w.analyses[key].about, query: new URLSearchParams(link).toString(), savedAt: saved })) },
    // The Dashboard in rows that fill: three figures of now, the weeks beside the last runs, then the charts
    // the whole width each, the runner's capacity first (the app names a chart by its view; the name kept is for a view gone).
    'dashboard.json': { tiles: [
      { id: 'week', kind: 'week' }, { id: 'form', kind: 'form' }, { id: 'last', kind: 'last' },
      { id: 'weekly', kind: 'weekly', size: 2 }, { id: 'recent', kind: 'recent' },
      { id: 'perf:capacity/critical', kind: 'perf', ref: 'capacity/critical', name: 'Capacity · Critical speed and power', size: 3 },
      { id: 'perf:capacity/efforts', kind: 'perf', ref: 'capacity/efforts', name: 'Capacity · Best efforts', size: 3 },
      { id: 'perf:load/form', kind: 'perf', ref: 'load/form', name: 'Load · Form', size: 3 },
    ] },
    // The planner: the autumn's races planned and run, the base after the break ahead, the library of their workouts.
    'plan.json': demoPlanner(anchor, lang),
    'setup.json': { state: 'done', at: saved },
  };
}

/** The tag dictionary of the demo folder: the workout types and the technique cue, in the folder's language. */
export function demoDictionary(lang: DemoLang): { workoutTypes: string[]; techniqueCues: string[] } {
  const w = WORDS[lang];
  return { workoutTypes: Object.values(w.types), techniqueCues: [w.cue] };
}

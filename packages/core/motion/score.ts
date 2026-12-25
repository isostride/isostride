/**
 * What the score of the technique is given by, as the runner may set it in Settings › Motion: for each metric from where to
 * where it gets 100 points, how much each area counts, and what a landing on the heel is worth. Only what differs from the
 * usual is kept, so that a better usual value reaches everybody who did not choose another.
 */

/** The areas of the technique, as the evaluation names them, and how much each counts. */
export const AREAS = {
  'Spring Mechanics': 2.5, Posture: 1.5, Cadence: 1.5, 'Vertical Efficiency': 1.5, 'Leg Mechanics': 2, 'Landing Mechanics': 2, 'Upper Body': 1, 'Pelvic & Stride': 1.5, 'Bilateral Symmetry': 1.5,
} as const;
export type Area = keyof typeof AREAS;

interface Judged {
  area: Area;
  /** As in the score in detail. */
  label: string;
  unit: string;
  /** 100 points from the first to the second; without a first, up to the second. */
  good: readonly [from: number | null, to: number];
  /** What may be set. */
  limits: readonly [least: number, most: number];
}
export const JUDGED = {
  contact: { area: 'Spring Mechanics', label: 'Ground contact', unit: 'ms', good: [140, 260], limits: [80, 500] },
  elasticity: { area: 'Spring Mechanics', label: 'Flight / contact ratio', unit: '×', good: [0.2, 1], limits: [0, 3] },
  duty: { area: 'Spring Mechanics', label: 'Duty factor', unit: '', good: [0.25, 0.42], limits: [0.1, 0.7] },
  lean: { area: 'Posture', label: 'Trunk lean', unit: '°', good: [5, 12], limits: [-10, 30] },
  sway: { area: 'Posture', label: 'Posture stability', unit: '°', good: [null, 0], limits: [0, 10] },
  cadence: { area: 'Cadence', label: 'Cadence', unit: 'spm', good: [170, 185], limits: [120, 240] },
  bounce: { area: 'Vertical Efficiency', label: 'Vertical oscillation', unit: 'cm', good: [null, 8], limits: [2, 20] },
  reach: { area: 'Vertical Efficiency', label: 'Stride length', unit: '× leg', good: [0.9, 1.4], limits: [0.3, 3] },
  kneeStance: { area: 'Leg Mechanics', label: 'Knee (mid-stance)', unit: '°', good: [115, 150], limits: [80, 180] },
  ankleStance: { area: 'Leg Mechanics', label: 'Ankle (mid-stance)', unit: '°', good: [78, 105], limits: [50, 150] },
  kneeLanding: { area: 'Landing Mechanics', label: 'Knee @ contact', unit: '°', good: [150, 170], limits: [110, 180] },
  ankleLanding: { area: 'Landing Mechanics', label: 'Ankle @ contact', unit: '°', good: [100, 130], limits: [70, 160] },
  shin: { area: 'Landing Mechanics', label: 'Tibia angle @ contact', unit: '°', good: [-10, 25], limits: [-30, 45] },
  ahead: { area: 'Landing Mechanics', label: 'Foot ahead of the hips', unit: 'cm', good: [null, 30], limits: [1, 60] },
  kneeBend: { area: 'Landing Mechanics', label: 'Knee flexion range', unit: '°', good: [15, 40], limits: [0, 80] },
  arms: { area: 'Upper Body', label: 'Arm swing', unit: '°', good: [40, 90], limits: [0, 150] },
  trunkTurn: { area: 'Upper Body', label: 'Trunk rotation', unit: '°', good: [8, 20], limits: [0, 60] },
  hipTurn: { area: 'Upper Body', label: 'Hip rotation', unit: '°', good: [6, 16], limits: [0, 60] },
  thighs: { area: 'Pelvic & Stride', label: 'Thigh separation', unit: '°', good: [30, 55], limits: [5, 100] },
  thighRange: { area: 'Pelvic & Stride', label: 'Thigh ROM', unit: '°', good: [25, 90], limits: [5, 150] },
  drop: { area: 'Pelvic & Stride', label: 'Pelvic drop', unit: '°', good: [null, 4], limits: [0.5, 20] },
  kneeSides: { area: 'Bilateral Symmetry', label: 'Knee L/R', unit: '°', good: [null, 5], limits: [0.5, 30] },
  ankleSides: { area: 'Bilateral Symmetry', label: 'Ankle L/R', unit: '°', good: [null, 4], limits: [0.5, 30] },
  hipSides: { area: 'Bilateral Symmetry', label: 'Hip L/R', unit: '°', good: [null, 5], limits: [0.5, 30] },
  stepSides: { area: 'Bilateral Symmetry', label: 'Step length L/R', unit: '%', good: [null, 5], limits: [0.5, 50] },
} as const satisfies Record<string, Judged>;
export type JudgedKey = keyof typeof JUDGED;

/** Points of a landing that is not on the forefoot or the whole foot, which has 100. */
const STRIKES = { heel: { label: 'Heel', points: 20 }, mixed: { label: 'Mixed', points: 60 } } as const;

export interface ScoreField {
  key: string;
  area: Area;
  label: string;
  /** Which number of the label it is. */
  part: 'from' | 'to' | 'points' | 'weight';
  unit: string;
  usual: number;
  least: number;
  most: number;
}
/** All that can be set, area by area. */
export const SCORE_FIELDS: readonly ScoreField[] = (Object.keys(AREAS) as Area[]).flatMap(area => [
  { key: `weight.${area}`, area, label: area, part: 'weight' as const, unit: '', usual: AREAS[area], least: 0, most: 10 },
  ...(area !== 'Landing Mechanics' ? [] : Object.entries(STRIKES).map(([k, s]) => ({ key: `strike.${k}`, area, label: s.label, part: 'points' as const, unit: '', usual: s.points, least: 0, most: 100 }))),
  ...Object.entries<Judged>(JUDGED).filter(([, j]) => j.area === area).flatMap(([k, { label, unit, good: [from, to], limits: [least, most] }]) => [
    ...(from === null ? [] : [{ key: `${k}.from`, area, label, part: 'from' as const, unit, usual: from, least, most }]),
    { key: `${k}.to`, area, label, part: 'to' as const, unit, usual: to, least, most },
  ]),
]);

/** What the runner set, by the key of the field; the usual where there is none. */
export type ScoreOwn = Record<string, number>;

const valueOf = (own: ScoreOwn, key: string) => own[key] ?? SCORE_FIELDS.find(f => f.key === key)!.usual;

/** The keys whose values cannot be used: out of their limits, a range that ends before it starts, or no area that counts. */
export function wrongScore(own: ScoreOwn): string[] {
  const wrong = SCORE_FIELDS.filter(({ key, least, most }) => key in own && !(own[key] >= least && own[key] <= most)).map(f => f.key);
  for (const [k, { good }] of Object.entries<Judged>(JUDGED)) {
    const ends = [`${k}.from`, `${k}.to`];
    if (good[0] !== null && ends.some(e => e in own) && !(valueOf(own, ends[0]) < valueOf(own, ends[1]))) wrong.push(...ends.filter(e => e in own));
  }
  const weights = Object.keys(AREAS).map(a => `weight.${a}`);
  if (weights.every(w => valueOf(own, w) === 0)) wrong.push(...weights);
  return [...new Set(wrong)];
}

/** The keys with the other end of each range among them: an end alone means another range. */
const wholeRanges = (keys: string[]) => new Set(keys.flatMap(k => /\.(from|to)$/.test(k) ? [k.replace(/\w+$/, 'from'), k.replace(/\w+$/, 'to')] : [k]));
/** `own` with these keys as `other` has them. */
const withKeysOf = (own: ScoreOwn, keys: Set<string>, other: ScoreOwn): ScoreOwn =>
  Object.fromEntries([...Object.entries(own).filter(([k]) => !keys.has(k)), ...Object.entries(other).filter(([k]) => keys.has(k))]);

/** What a file holds, without what cannot be used and what is the usual anyway. */
export function parseScore(v: unknown): ScoreOwn {
  const held = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const own: ScoreOwn = Object.fromEntries(SCORE_FIELDS.filter(f => typeof held[f.key] === 'number' && held[f.key] !== f.usual).map(f => [f.key, held[f.key] as number]));
  return usableScore(own, {});
}

/** What was typed, with what cannot be used of it as it was before. */
export function usableScore(typed: ScoreOwn, before: ScoreOwn): ScoreOwn {
  const wrong = wrongScore(typed);
  if (!wrong.length) return typed;
  const usable = withKeysOf(typed, wholeRanges(wrong), before);
  return wrongScore(usable).length ? before : usable;
}

/** What was changed from `from` to `to`, made to what is kept `now`: what somebody else set meanwhile stays. */
export function rebaseScore(now: ScoreOwn, from: ScoreOwn, to: ScoreOwn): ScoreOwn {
  const changed = Object.keys({ ...from, ...to }).filter(k => from[k] !== to[k]), next = withKeysOf(now, wholeRanges(changed), to);
  return wrongScore(next).length ? to : next;   // both took the weight of the last areas that count
}

/** What the evaluation judges by. */
export interface Rules {
  /**
   * A value as it lies in the usual range: at its start when at the start of the runner's own, as far beyond its end as beyond
   * theirs. So points, words and advice, which are all set for the usual range, agree with each other in any other too.
   */
  at<T extends number | null>(key: JudgedKey, value: T): T;
  /** The runner's own range; null while it is the usual. */
  own(key: JudgedKey): [from: number, to: number] | null;
  weight(area: Area): number;
  strike(kind: keyof typeof STRIKES): number;
}
export function rulesOf(own: ScoreOwn = {}): Rules {
  const range = (key: JudgedKey): [number, number] | null => {
    if (!(`${key}.from` in own) && !(`${key}.to` in own)) return null;
    return [JUDGED[key].good[0] === null ? 0 : valueOf(own, `${key}.from`), valueOf(own, `${key}.to`)];
  };
  return {
    at: (key, value) => {
      const mine = range(key);
      if (value === null || !mine) return value;
      const [from, to] = mine, [usualFrom, usualTo] = [JUDGED[key].good[0] ?? 0, JUDGED[key].good[1]];
      const put = value > to ? usualTo + (value - to) : value < from ? usualFrom + (value - from) : to === from ? usualTo : usualFrom + (value - from) / (to - from) * (usualTo - usualFrom);
      return put as typeof value;
    },
    own: range,
    weight: area => valueOf(own, `weight.${area}`),
    strike: kind => valueOf(own, `strike.${kind}`),
  };
}

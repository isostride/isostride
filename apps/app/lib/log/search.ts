import type { IndexedRun } from '@/lib/kernel';
import { LOCALES, toDistance } from '@/lib/i18n';
import { localDay } from './weeks';

/**
 * The search of the Runs screen ("doloz podstawowe sprawy dotyczace z przesukiwaniem kalendarza i
 * wyszuiwaniem treningow"): words over what is known of a run, a workout type, a distance range.
 */
export interface RunSearch {
  text: string;
  /**
   * the tags a run must carry, each a kind's id and its value, all of them (the runner's "czy w runs moge filtrowac po tagach?",
   * 1 Dec 2026): the workout type ("workoutType"), the form focus ("techniqueCue") or a kind of the runner's own
   */
  tags: [string, string][];
  /** in the unit of distance shown, km or mi (requirement "Units chosen"), inclusive; null: no bound */
  minKm: number | null;
  maxKm: number | null;
}

export const NO_SEARCH: RunSearch = { text: '', tags: [], minKm: null, maxKm: null };

export const isSearching = (s: RunSearch) => s.text.trim() !== '' || s.tags.length > 0 || s.minKm !== null || s.maxKm !== null;

/** A run's value of a kind of tag, as the index holds it. */
export function runTagValue(r: IndexedRun, kind: string): string | null {
  if (kind === 'workoutType') return r.workoutType ?? null;
  if (kind === 'techniqueCue') return r.techniqueCue ?? null;
  return r.tags?.[kind] ?? null;
}

/** The names of a day's month and weekday in a language: the month alone and as in a date ("listopad", "24 listopada"), short, the weekday. */
const dayNames = (d: Date, tag: string) => [
  d.toLocaleDateString(tag, { month: 'long' }), d.toLocaleDateString(tag, { day: 'numeric', month: 'long' }),
  d.toLocaleDateString(tag, { month: 'short' }), d.toLocaleDateString(tag, { weekday: 'long' }),
];

/**
 * What the words of a search look through: the run's title, note, tags, gear, watch and its date,
 * its month and weekday named in every language of the app ("november", "listopad", "wtorek").
 */
function haystack(r: IndexedRun): string {
  let text = haystacks.get(r);
  if (text === undefined) haystacks.set(r, (text = haystackOf(r)));
  return text;
}

/** Each run's text, made once (a run read again from the index is a new object, its text made again). */
const haystacks = new WeakMap<IndexedRun, string>();

function haystackOf(r: IndexedRun): string {
  const day = localDay(r.startTime);
  const d = new Date(`${day}T12:00:00`);
  const words = [
    r.title, r.note, r.workoutType, r.techniqueCue, ...Object.values(r.tags ?? {}), r.shoes, r.device, r.heartRateSource,
    day, ...dayNames(d, 'en-GB'), ...LOCALES.filter((l) => l.key !== 'en').flatMap((l) => dayNames(d, l.tag)), String(d.getFullYear()),
  ];
  return words.filter(Boolean).join(' ').toLowerCase();
}

/** Whether a run matches: every word found, every tag asked carried, its distance within the range. */
export function matchesSearch(r: IndexedRun, s: RunSearch): boolean {
  const km = toDistance(r.distance);
  if (s.tags.some(([kind, value]) => runTagValue(r, kind) !== value)) return false;
  if (s.minKm !== null && km < s.minKm) return false;
  if (s.maxKm !== null && km > s.maxKm) return false;
  const words = s.text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = haystack(r);
  return words.every((w) => hay.includes(w));
}

const km = (v: string | null) => (v === null || v.trim() === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Number(v));

/** The search a link gives (q, tag=<kind>:<value> as many as asked, min, max); a link's type= of before, a workout type. */
export function searchFromParams(p: URLSearchParams): RunSearch {
  const tags = p.getAll('tag').flatMap((x): [string, string][] => { const i = x.indexOf(':'); return i > 0 && i < x.length - 1 ? [[x.slice(0, i), x.slice(i + 1)]] : []; });
  const type = p.get('type');
  // i18n-ignore: a kind's id
  if (type && !tags.some(([k]) => k === 'workoutType')) tags.unshift(['workoutType', type]);
  return { text: p.get('q') ?? '', tags, minKm: km(p.get('min')), maxKm: km(p.get('max')) };
}

/** The search written into a link's query, over its other parts. */
export function searchToParams(s: RunSearch, into: URLSearchParams = new URLSearchParams()): URLSearchParams {
  const p = new URLSearchParams(into);
  p.delete('type');
  p.delete('tag');
  for (const [kind, value] of s.tags) p.append('tag', `${kind}:${value}`);
  for (const [k, v] of [['q', s.text.trim() ? s.text : null], ['min', s.minKm === null ? null : String(s.minKm)], ['max', s.maxKm === null ? null : String(s.maxKm)]] as const) {
    if (v === null) p.delete(k); else p.set(k, v);
  }
  return p;
}

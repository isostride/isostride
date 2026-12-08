import { PATHS, readJson, writeJson, type DataFolder } from '@/lib/fs';
import { msg } from '@/lib/i18n';

/** What the runner says about one run (user/run-tags.json). */
export interface RunTag {
  /** the runner's own title of the run (a COROS test, a race): criteria blocks filter by it */
  title?: string;
  workoutType?: string;
  techniqueCue?: string;
  /** the value of each of the runner's own kinds of tag, by the kind's id (one a kind) */
  extra?: Record<string, string>;
  /** id of the shoes worn instead of the ones assigned by date */
  shoesOverride?: string;
  /** the foot pod the speed and distance came from instead of the one of the date: its id, or 'none' for the watch's own */
  footPodOverride?: string;
  note?: string;
}

/**
 * A kind of tag of the runner's own (the runner's "dodaj mi mozliwosc dokladania nowych typow tagow ... teraz mam 2 hardcoded",
 * 1 Dec 2026): its name and the values to choose from; a run has one value of it at most ("Jedna wartość").
 */
export interface TagKindDef {
  /** fixed when made: the key of its values on the runs, in the rules and in the links */
  id: string;
  name: string;
  values: string[];
}

export interface TagDictionary {
  workoutTypes: string[];
  techniqueCues: string[];
  /** the names the runner gave the two built-in kinds ("Zostają, można zmienić nazwę"); none: the app's */
  names?: { workoutType?: string; techniqueCue?: string };
  /** the runner's own kinds, in their order */
  kinds?: TagKindDef[];
}

export interface RunTagsFile {
  dictionary: TagDictionary;
  /** by run id */
  tags: Record<string, RunTag>;
}

export const DEFAULT_DICTIONARY: TagDictionary = {
  workoutTypes: ['easy', 'long', 'tempo', 'intervals', 'race'],
  // The cues a run was focused on (the runner's "dodaj itemy do technique cue", 1 Dec 2026): the common ones of running form.
  techniqueCues: ['cadence', 'relaxed shoulders', 'forward lean', 'quick feet', 'soft landing', 'arm swing', 'tall posture', 'breathing'],
};

/**
 * Values the built-in kinds offer to add with a click, beyond those of a new folder (a folder made before them keeps its own
 * lists), and kinds offered with their values (the runner's "dodaj domyslne weather .... lub conditions ... co sugerujesz?",
 * answered: weather and surface apart, as a run has one value of a kind, and the watch records the temperature itself). The
 * runner's data once added, so in each language of the app its own words, not texts translated on the screen.
 */
interface Suggestions { workoutType: string[]; techniqueCue: string[]; kinds: { name: string; values: string[] }[] }
const SUGGESTIONS: Record<'en' | 'pl', Suggestions> = {
  en: {
    workoutType: ['easy', 'long', 'tempo', 'intervals', 'race', 'recovery', 'threshold', 'hills', 'fartlek', 'progression'],
    techniqueCue: ['cadence', 'relaxed shoulders', 'forward lean', 'quick feet', 'soft landing', 'arm swing', 'tall posture', 'breathing', 'hip extension', 'midfoot strike'],
    kinds: [
      // i18n-ignore: the runner's data in its language, not a text of the app
      { name: 'Weather', values: ['sunny', 'cloudy', 'rain', 'wind', 'snow', 'heat', 'cold', 'humid', 'fog'] },
      // i18n-ignore: the runner's data in its language, not a text of the app
      { name: 'Surface', values: ['road', 'trail', 'track', 'treadmill', 'gravel', 'grass', 'sand'] },
    ],
  },
  pl: {
    workoutType: ['spokojny', 'długi', 'tempo', 'interwały', 'zawody', 'regeneracyjny', 'progowy', 'podbiegi', 'fartlek', 'narastający'],
    techniqueCue: ['kadencja', 'luźne ramiona', 'pochylenie do przodu', 'szybkie stopy', 'miękkie lądowanie', 'praca ramion', 'wyprostowana sylwetka', 'oddech', 'wyprost biodra', 'lądowanie na śródstopiu'],
    kinds: [
      // i18n-ignore: the runner's data in its language, not a text of the app
      { name: 'Pogoda', values: ['słonecznie', 'pochmurno', 'deszcz', 'wiatr', 'śnieg', 'upał', 'zimno', 'parno', 'mgła'] },
      // i18n-ignore: the runner's data in its language, not a text of the app
      { name: 'Nawierzchnia', values: ['asfalt', 'trail', 'bieżnia', 'bieżnia mechaniczna', 'szuter', 'trawa', 'piasek'] },
    ],
  },
};
/** The suggestions in a language of the app (English for any other). */
export const suggestionsIn = (lang: string): Suggestions => SUGGESTIONS[lang === 'pl' ? 'pl' : 'en'];

export async function readRunTags(folder: DataFolder): Promise<RunTagsFile> {
  return (await readJson<RunTagsFile>(folder, PATHS.runTags)) ?? { dictionary: { ...DEFAULT_DICTIONARY }, tags: {} };
}

/**
 * Sets one run's tags in the file as it is now, not as a screen read it when it opened: written back whole
 * from a screen's copy, a note set meanwhile in another window (or by another screen of this one) was gone
 * (the review of 26 Nov 2026).
 */
export async function saveRunTag(folder: DataFolder, runId: string, tag: RunTag): Promise<RunTagsFile> {
  const file = await readRunTags(folder);
  const next = { ...file, tags: { ...file.tags, [runId]: tag } };
  await writeRunTags(folder, next);
  return next;
}

export async function writeRunTags(folder: DataFolder, file: RunTagsFile): Promise<void> {
  // Empty tags are dropped so the file holds only what the runner entered.
  const tags = Object.fromEntries(
    Object.entries(file.tags)
      .map(([id, t]) => [id, Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined && v !== '' && !(typeof v === 'object' && !Object.keys(v).length)))] as const)
      .filter(([, t]) => Object.keys(t).length > 0),
  );
  await writeJson(folder, PATHS.runTags, { dictionary: file.dictionary, tags } satisfies RunTagsFile);
}

/** The two lists of the tag dictionary, and the field of a run's tag each fills. */
export type TagKind = 'workoutTypes' | 'techniqueCues';
const FIELD: Record<TagKind, 'workoutType' | 'techniqueCue'> = { workoutTypes: 'workoutType', techniqueCues: 'techniqueCue' };

/** The built-in kinds: their ids (a run's field), their lists in the dictionary and their names (shown with t() until renamed). */
export const BUILT_IN_KINDS = [
  { id: 'workoutType', list: 'workoutTypes', name: msg('Workout type') },
  { id: 'techniqueCue', list: 'techniqueCues', name: msg('Form focus') },
] as const;
export type BuiltInKind = (typeof BUILT_IN_KINDS)[number]['id'];
export const isBuiltInKind = (id: string): id is BuiltInKind => BUILT_IN_KINDS.some((k) => k.id === id);

/** Every kind of tag, the built-in ones first: its id, its name (null: the app's, shown with t()), its values. */
export interface TagKindInfo {
  id: string;
  builtIn: boolean;
  /** the runner's name of it; for a built-in one not renamed, null */
  own: string | null;
  /** the app's name of a built-in one (a key shown with t()) */
  name: string;
  values: string[];
}
export function tagKindsOf(d: TagDictionary): TagKindInfo[] {
  return [
    ...BUILT_IN_KINDS.map((k) => ({ id: k.id, builtIn: true, own: d.names?.[k.id] ?? null, name: k.name, values: d[k.list] })),
    ...(d.kinds ?? []).map((k) => ({ id: k.id, builtIn: false, own: k.name, name: k.name, values: k.values })),
  ];
}

/** A run's value of a kind of tag. */
export function tagValue(tag: RunTag, kind: string): string | undefined {
  return isBuiltInKind(kind) ? tag[kind] : tag.extra?.[kind];
}
/** A run's tag with a value of a kind set (none: cleared). */
export function withTagValue(tag: RunTag, kind: string, v: string | undefined): RunTag {
  if (isBuiltInKind(kind)) return { ...tag, [kind]: v || undefined };
  const extra = { ...tag.extra };
  if (v) extra[kind] = v; else delete extra[kind];
  return { ...tag, extra: Object.keys(extra).length ? extra : undefined };
}

/** A new kind's id: short, not one of the kinds there are. */
export function newKindId(d: TagDictionary): string {
  const taken = new Set(tagKindsOf(d).map((k) => k.id));
  let id = '';
  do id = `k${Math.random().toString(36).slice(2, 7)}`; while (taken.has(id));
  return id;
}

/** The dictionary with a kind of the runner's added at the end, with values when given (its name trimmed; none or one there already: unchanged). */
export function addKind(file: RunTagsFile, name: string, values: string[] = [], id: string = newKindId(file.dictionary)): RunTagsFile {
  const n = name.trim();
  if (!n || tagKindsOf(file.dictionary).some((k) => k.id === id || (k.own ?? k.name).toLowerCase() === n.toLowerCase())) return file;
  return { ...file, dictionary: { ...file.dictionary, kinds: [...(file.dictionary.kinds ?? []), { id, name: n, values: [...new Set(values)] }] } };
}


/** A kind renamed: a built-in one gets the runner's name (empty: the app's again), one of the runner's its new name. */
export function renameKind(file: RunTagsFile, kind: string, name: string): RunTagsFile {
  const n = name.trim();
  if (isBuiltInKind(kind)) {
    const names = { ...file.dictionary.names, [kind]: n || undefined };
    if (!n) delete names[kind];
    return { ...file, dictionary: { ...file.dictionary, names: Object.keys(names).length ? names : undefined } };
  }
  if (!n) return file;
  return { ...file, dictionary: { ...file.dictionary, kinds: (file.dictionary.kinds ?? []).map((k) => (k.id === kind ? { ...k, name: n } : k)) } };
}

/** A kind of the runner's deleted, with its values on every run (a built-in one stays). */
export function removeKind(file: RunTagsFile, kind: string): RunTagsFile {
  if (isBuiltInKind(kind)) return file;
  return {
    dictionary: { ...file.dictionary, kinds: (file.dictionary.kinds ?? []).filter((k) => k.id !== kind) },
    tags: Object.fromEntries(Object.entries(file.tags).map(([id, t]) => [id, withTagValue(t, kind, undefined)])),
  };
}

/** The values of a kind replaced in the dictionary. */
export function withKindValues(file: RunTagsFile, kind: string, change: (values: string[]) => string[]): RunTagsFile {
  const b = BUILT_IN_KINDS.find((k) => k.id === kind);
  if (b) return { ...file, dictionary: { ...file.dictionary, [b.list]: change(file.dictionary[b.list]) } };
  return { ...file, dictionary: { ...file.dictionary, kinds: (file.dictionary.kinds ?? []).map((k) => (k.id === kind ? { ...k, values: change(k.values) } : k)) } };
}

/** The value of one of the runner's kinds renamed, in the dictionary and on every run tagged with it. */
export function renameKindValue(file: RunTagsFile, kind: string, from: string, to: string): RunTagsFile {
  const b = BUILT_IN_KINDS.find((k) => k.id === kind);
  if (b) return renameTag(file, b.list, from, to);
  const name = to.trim();
  const list = file.dictionary.kinds?.find((k) => k.id === kind)?.values ?? [];
  if (!name || name === from || !list.includes(from) || list.includes(name)) return file;
  const renamed = withKindValues(file, kind, (vs) => vs.map((v) => (v === from ? name : v)));
  return { ...renamed, tags: Object.fromEntries(Object.entries(renamed.tags).map(([id, t]) => [id, t.extra?.[kind] === from ? withTagValue(t, kind, name) : t])) };
}

/**
 * The tags with one renamed (the runner's "jak juz stworze tag to tez nie moge zmienic jego nazwy"):
 * in the dictionary, in its place, and on every run tagged with it. Unchanged when the new name is
 * empty, the same, or another tag of the list already.
 */
export function renameTag(file: RunTagsFile, kind: TagKind, from: string, to: string): RunTagsFile {
  const name = to.trim();
  const list = file.dictionary[kind];
  if (!name || name === from || !list.includes(from) || list.includes(name)) return file;
  const field = FIELD[kind];
  return {
    dictionary: { ...file.dictionary, [kind]: list.map((v) => (v === from ? name : v)) },
    tags: Object.fromEntries(Object.entries(file.tags).map(([id, t]) => [id, t[field] === from ? { ...t, [field]: name } : t])),
  };
}

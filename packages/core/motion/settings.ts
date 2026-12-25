/** What an analysis starts from, as the runner set it in Settings › Motion: a file of the data folder beside the other settings. */
import { type DataFolder, PATHS, readJson, writeJson } from '@isostride/core/fs';
import type { AnalysisOptions } from './protocol';
import { parseScore, rebaseScore, type ScoreOwn, usableScore } from './score';

/** All of an analysis but the part of the video, which is of that video. */
export type MotionSettings = Omit<AnalysisOptions, 'from' | 'to' | 'personSure' | 'score'> & { personSure: number; score: ScoreOwn };

/** How sure the detector has to be that it sees a person, as the network was published with. */
export const PERSON_SURE = 0.3;
export const MOTION_DEFAULTS: MotionSettings = { heightCm: null, side: 'auto', view: 'auto', step: 1, personSure: PERSON_SURE, depth: false, strobe: false, score: {} };

export type Limits = { least: number; most: number };
/** Centimetres and a share of 1. */
export const HEIGHT: Limits = { least: 100, most: 230 }, SURE: Limits = { least: 0.1, most: 0.9 };
export const SIDES_TO_CHOOSE = ['auto', 'left', 'right'] as const, VIEWS_TO_CHOOSE = ['auto', 'side', 'front', 'rear'] as const, STEPS = [1, 2, 3] as const;

export const within = (v: unknown, { least, most }: Limits): v is number => typeof v === 'number' && v >= least && v <= most;

/** What a file holds, each value that is none taken as not set: the file may be of another version, or edited by hand. */
export function parseMotionSettings(v: unknown): MotionSettings {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const one = <T>(from: readonly T[], value: unknown, usual: T): T => from.includes(value as T) ? value as T : usual;
  return {
    heightCm: within(s.heightCm, HEIGHT) ? s.heightCm : null,
    side: one(SIDES_TO_CHOOSE, s.side, 'auto'), view: one(VIEWS_TO_CHOOSE, s.view, 'auto'), step: one<number>(STEPS, s.step, 1),
    personSure: within(s.personSure, SURE) ? s.personSure : PERSON_SURE,
    depth: s.depth === true, strobe: s.strobe === true, score: parseScore(s.score),
  };
}

/** Null when nothing was set yet, or the file, edited by hand or cut off, cannot be read: that is no reason to refuse the other settings. */
export async function readMotionSettings(folder: DataFolder): Promise<MotionSettings | null> {
  const file = await readJson<unknown>(folder, PATHS.motionSettings).catch((e: unknown) => { if (e instanceof SyntaxError) return null; throw e; });
  return file ? parseMotionSettings(file) : null;
}

export const writeMotionSettings = (folder: DataFolder, settings: MotionSettings): Promise<void> => writeJson(folder, PATHS.motionSettings, parseMotionSettings(settings));

/** What was typed, with what cannot be used of it as it was before. */
export const usableSettings = (typed: MotionSettings, before: MotionSettings): MotionSettings => ({
  ...typed,
  heightCm: typed.heightCm === null || within(typed.heightCm, HEIGHT) ? typed.heightCm : before.heightCm,
  personSure: within(typed.personSure, SURE) ? typed.personSure : before.personSure,
  score: usableScore(typed.score, before.score),
});

/** What was changed from `from` to `to`, made to the settings as they are `now`: what somebody else set meanwhile stays. */
export function rebaseSettings(now: MotionSettings, from: MotionSettings, to: MotionSettings): MotionSettings {
  const changed = Object.entries(to).filter(([k, v]) => k !== 'score' && v !== from[k as keyof MotionSettings]);
  return { ...now, ...Object.fromEntries(changed), score: rebaseScore(now.score, from.score, to.score) };
}

/** Writes only what differs between the two, on top of the file as it is now: another tab or the MCP server may have changed the rest. */
export async function changeMotionSettings(folder: DataFolder, from: MotionSettings, to: MotionSettings): Promise<void> {
  await writeMotionSettings(folder, rebaseSettings(await readMotionSettings(folder) ?? MOTION_DEFAULTS, from, to));
}

export const sameMotionSettings = (a: MotionSettings, b: MotionSettings) => JSON.stringify(parseMotionSettings(a)) === JSON.stringify(parseMotionSettings(b));

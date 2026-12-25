/** What an analysis starts from, as the runner set it in Settings › Motion: a file of the data folder beside the other settings. */
import { type DataFolder, PATHS, readJson, writeJson } from '@isostride/core/fs';
import type { GivenSegments } from './segments';
import type { AnalysisOptions } from './protocol';

/** All of an analysis but the part of the video, which is of that video. */
export type MotionSettings = Omit<AnalysisOptions, 'from' | 'to' | 'personSure'> & { personSure: number };

/** How sure the detector has to be that it sees a person, as the network was published with. */
export const PERSON_SURE = 0.3;
export const MOTION_DEFAULTS: MotionSettings = { heightCm: null, segments: {}, side: 'auto', view: 'auto', step: 1, personSure: PERSON_SURE, depth: false, strobe: false };

export type Limits = { least: number; most: number };
/** Centimetres, centimetres and a share of 1. */
export const HEIGHT: Limits = { least: 100, most: 230 }, LENGTH: Limits = { least: 5, most: 100 }, SURE: Limits = { least: 0.1, most: 0.9 };
export const SEGMENT_NAMES = ['shank', 'thigh', 'hip_width', 'upper_arm', 'forearm'] as const satisfies readonly (keyof GivenSegments)[];
export const SIDES_TO_CHOOSE = ['auto', 'left', 'right'] as const, VIEWS_TO_CHOOSE = ['auto', 'side', 'front', 'rear'] as const, STEPS = [1, 2, 3] as const;

export const within = (v: unknown, { least, most }: Limits): v is number => typeof v === 'number' && v >= least && v <= most;

/** What a file holds, each value that is none taken as not set: the file may be of another version, or edited by hand. */
export function parseMotionSettings(v: unknown): MotionSettings {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, lengths = (s.segments && typeof s.segments === 'object' ? s.segments : {}) as Record<string, unknown>;
  const one = <T>(from: readonly T[], value: unknown, usual: T): T => from.includes(value as T) ? value as T : usual;
  return {
    heightCm: within(s.heightCm, HEIGHT) ? s.heightCm : null,
    segments: Object.fromEntries(SEGMENT_NAMES.filter(n => within(lengths[n], LENGTH)).map(n => [n, lengths[n]])),
    side: one(SIDES_TO_CHOOSE, s.side, 'auto'), view: one(VIEWS_TO_CHOOSE, s.view, 'auto'), step: one<number>(STEPS, s.step, 1),
    personSure: within(s.personSure, SURE) ? s.personSure : PERSON_SURE,
    depth: s.depth === true, strobe: s.strobe === true,
  };
}

/** Null when nothing was set yet. */
export async function readMotionSettings(folder: DataFolder): Promise<MotionSettings | null> {
  const file = await readJson<unknown>(folder, PATHS.motionSettings);
  return file ? parseMotionSettings(file) : null;
}

export const writeMotionSettings = (folder: DataFolder, settings: MotionSettings): Promise<void> => writeJson(folder, PATHS.motionSettings, parseMotionSettings(settings));

export const sameMotionSettings = (a: MotionSettings, b: MotionSettings) => JSON.stringify(parseMotionSettings(a)) === JSON.stringify(parseMotionSettings(b));

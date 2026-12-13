import { PATHS, readJson, writeJson, type DataFolder } from '@isostride/core/fs';
import { dayOfTime } from '@isostride/core/kernel';

export type GearType = 'shoes' | 'hrSensor' | 'footPod';

/** A pair of shoes, a heart rate sensor or a foot pod (a Stryd), with the date range of its use (user/gear.json). */
export interface Gear {
  id: string;
  name: string;
  type: GearType;
  /** first day of use, YYYY-MM-DD */
  from: string;
  /** last day of use, YYYY-MM-DD; null while still in use */
  to: string | null;
}

/** The shoes of a run: those set on the run, otherwise those in use on its day; with whether set on the run. */
export function shoesOf(gear: Gear[], override: string | undefined, day: string): { shoes: Gear | null; overridden: boolean } {
  const set = override ? gear.find((g) => g.id === override && g.type === 'shoes') ?? null : null;
  return set ? { shoes: set, overridden: true } : { shoes: gearOn(gear, 'shoes', day), overridden: false };
}

/** A run's foot pod as the runner set it, instead of the one of the date: a foot pod's id, or none (the watch's own speed). */
export const NO_FOOT_POD = 'none';

/**
 * The foot pod of a run: the one the runner set on the run, none when set so, otherwise the one in use on the run's day
 * (as the shoes are); with whether it was set on the run.
 */
export function footPodOf(gear: Gear[], override: string | undefined, day: string): { pod: Gear | null; overridden: boolean } {
  if (override === NO_FOOT_POD) return { pod: null, overridden: true };
  const set = override ? gear.find((g) => g.id === override && g.type === 'footPod') ?? null : null;
  return set ? { pod: set, overridden: true } : { pod: gearOn(gear, 'footPod', day), overridden: false };
}

export interface GearFile {
  gear: Gear[];
}

export async function readGear(folder: DataFolder): Promise<Gear[]> {
  return (await readJson<GearFile>(folder, PATHS.gear))?.gear ?? [];
}

export async function writeGear(folder: DataFolder, gear: Gear[]): Promise<void> {
  await writeJson(folder, PATHS.gear, { gear } satisfies GearFile);
}

/** The local calendar day of an ISO time, YYYY-MM-DD (core/kernel's). */
export const dayOf = dayOfTime;

/** The gear of a type whose date range of use covers the day; the most recently started when ranges overlap. */
export function gearOn(gear: Gear[], type: GearType, day: string): Gear | null {
  const covering = gear.filter((g) => g.type === type && g.from <= day && (g.to === null || day <= g.to));
  covering.sort((a, b) => b.from.localeCompare(a.from));
  return covering[0] ?? null;
}

export function newGearId(): string {
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

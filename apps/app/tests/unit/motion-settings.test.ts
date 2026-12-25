import { describe, expect, it } from 'vitest';
import { BrowserFolder, PATHS, writeJson } from '@isostride/core/fs';
import { AREAS, MOTION_DEFAULTS, type MotionSettings, parseMotionSettings, readMotionSettings, sameMotionSettings, writeMotionSettings } from '@isostride/core/motion';
import { readSettings, writeSettings } from '@isostride/core/settings';
import { keepSettings } from '@/app/motion/settings';
import { boxesOf } from '@/workers/motion/pixels';
import { dirHandle, MemDir } from '../support/memFolder';

const open = () => new BrowserFolder(dirHandle(new MemDir('data')));
const OWN: MotionSettings = { heightCm: 178.5, side: 'left', view: 'side', step: 2, personSure: 0.2, depth: true, strobe: true, score: { 'cadence.from': 175, 'weight.Posture': 0 } };

describe('Settings of Motion', () => {
  it('Kept in the data folder, and not lost when other settings are saved', async () => {
    const folder = open();
    expect(await readMotionSettings(folder)).toBeNull();
    await writeMotionSettings(folder, OWN);
    await writeSettings(folder, await readSettings(folder));
    expect(await readMotionSettings(folder)).toEqual(OWN);
  });

  it('A value that cannot be used is taken as not set, the others stay', async () => {
    const folder = open();
    await writeJson(folder, PATHS.motionSettings, { ...OWN, heightCm: 1.78, view: 'above', step: 7, personSure: 30 });
    expect(await readMotionSettings(folder)).toEqual({ ...OWN, heightCm: null, view: 'auto', step: 1, personSure: 0.3 });
    for (const nothing of [null, 'text', 5, []]) expect(parseMotionSettings(nothing)).toEqual(MOTION_DEFAULTS);
  });

  it('A range or a weight that cannot be used is left out, and one that is the usual is not kept', () => {
    const score = (v: object) => parseMotionSettings({ score: v }).score;
    expect(score({ 'cadence.from': 172, 'cadence.to': 190, 'bounce.to': 9.5, 'strike.heel': 80 })).toEqual({ 'cadence.from': 172, 'cadence.to': 190, 'bounce.to': 9.5, 'strike.heel': 80 });
    expect(score({ 'cadence.from': 170, 'weight.Posture': 1.5 })).toEqual({});
    expect(score({ 'cadence.from': 190, 'bounce.to': '9', 'lean.to': 90, 'weight.Cadence': -1, nothing: 5 })).toEqual({});   // 190 is over the usual end of 185
    expect(score(Object.fromEntries(Object.keys(AREAS).map(a => [`weight.${a}`, 0])))).toEqual({});
  });

  it('Who the detector is less sure of than set is nobody', () => {
    const answer = Float32Array.of(10, 20, 30, 60, 0.8, 50, 20, 70, 60, 0.25, 0, 0, 5, 5, 0.05);
    const found = (least: number) => boxesOf(answer, 3, 0.5, least);
    expect(found(MOTION_DEFAULTS.personSure)).toEqual([{ x1: 20, y1: 40, x2: 60, y2: 120 }]);
    expect(found(0.2)).toHaveLength(2);
    expect(found(0.9)).toEqual([]);
  });

  it('The lengths of the body, which version 0.3 kept, are left out', async () => {
    const folder = open(), before = { ...OWN, segments: { shank: 43 } };
    await writeJson(folder, PATHS.motionSettings, before);
    expect(await readMotionSettings(folder)).toEqual(OWN);
    expect(sameMotionSettings(OWN, before)).toBe(true);
    expect(sameMotionSettings(OWN, { ...OWN, heightCm: 178 })).toBe(false);
  });

  it('Changed quickly, the file ends with the last change', async () => {
    const folder = open();
    await Promise.all([170, 171, 172].map(heightCm => keepSettings(folder, { ...OWN, heightCm })));
    expect((await readMotionSettings(folder))!.heightCm).toBe(172);
  });
});

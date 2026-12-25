import { describe, expect, it } from 'vitest';
import { BrowserFolder, PATHS, writeJson } from '@isostride/core/fs';
import { AREAS, changeMotionSettings, MOTION_DEFAULTS, type MotionSettings, parseMotionSettings, readMotionSettings, sameMotionSettings, usableSettings, writeMotionSettings } from '@isostride/core/motion';
import { readSettings, writeSettings } from '@isostride/core/settings';
import { keepFilled, keepSettings, withFilled } from '@/app/motion/settings';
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
    const known = { at: MOTION_DEFAULTS };
    await Promise.all([170, 171, 172].map(heightCm => keepSettings(folder, known, { ...OWN, heightCm })));
    expect(await readMotionSettings(folder)).toEqual({ ...OWN, heightCm: 172 });
  });

  it('A change is made to the file as it is now: what another tab or the MCP server set stays', async () => {
    const folder = open(), seen = { ...OWN, score: {} };
    await writeMotionSettings(folder, { ...seen, view: 'rear', score: { 'cadence.from': 175, 'cadence.to': 195, 'weight.Cadence': 5 } });
    await changeMotionSettings(folder, seen, { ...seen, heightCm: 179 });
    expect(await readMotionSettings(folder)).toEqual({ ...seen, heightCm: 179, view: 'rear', score: { 'cadence.from': 175, 'cadence.to': 195, 'weight.Cadence': 5 } });
    // One range set in both: the later one, whole; a value taken back is taken back alone
    await changeMotionSettings(folder, seen, { ...seen, score: { 'cadence.to': 172 } });
    expect((await readMotionSettings(folder))!.score).toEqual({ 'cadence.to': 172, 'weight.Cadence': 5 });
    await changeMotionSettings(folder, { ...seen, score: { 'weight.Cadence': 5 } }, seen);
    expect((await readMotionSettings(folder))!.score).toEqual({ 'cadence.to': 172 });
  });

  it('What the folder did not take is written with the next change', async () => {
    const folder = open(), known = { at: MOTION_DEFAULTS }, write = folder.writeText.bind(folder);
    folder.writeText = () => Promise.reject(new Error('full'));
    await expect(keepSettings(folder, known, { ...MOTION_DEFAULTS, heightCm: 180 })).rejects.toThrow('full');
    folder.writeText = write;
    await keepSettings(folder, known, { ...MOTION_DEFAULTS, heightCm: 180, view: 'side' });
    expect(await readMotionSettings(folder)).toEqual({ ...MOTION_DEFAULTS, heightCm: 180, view: 'side' });
  });

  it('A refused value leaves what was there before it was typed, and the others are kept', () => {
    const before = { ...OWN, score: { 'bounce.to': 10, 'cadence.from': 175 } };
    expect(usableSettings({ ...before, heightCm: 1.78, view: 'rear', score: { 'bounce.to': 95, 'cadence.from': 175, 'weight.Posture': 3 } }, before))
      .toEqual({ ...before, view: 'rear', score: { 'bounce.to': 10, 'cadence.from': 175, 'weight.Posture': 3 } });
    // The ends of a range go together
    expect(usableSettings({ ...before, personSure: NaN, score: { 'cadence.from': 178, 'cadence.to': 1 } }, before)).toEqual({ ...before, score: { 'cadence.from': 175 } });
  });

  it('A range in the file with one end that cannot be used is not half kept', () => {
    expect(parseMotionSettings({ score: { 'kneeStance.from': 150, 'kneeStance.to': 181 } }).score).toEqual({});
  });

  it('What was filled in for a video stays on top of settings changed meanwhile', () => {
    const folder = open(), changed = { ...OWN, step: 3 };
    keepFilled({ folder, from: OWN, to: { ...OWN, heightCm: 165, side: 'right' } });
    expect(withFilled(folder, changed)).toEqual({ ...changed, heightCm: 165, side: 'right' });
    expect(withFilled(open(), changed)).toEqual(changed);
    keepFilled(null);
    expect(withFilled(folder, changed)).toEqual(changed);
  });
});

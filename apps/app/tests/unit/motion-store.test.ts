import { describe, expect, it, vi } from 'vitest';
import { BrowserFolder, PATHS, readJson, writeJson } from '@isostride/core/fs';
import {
  AREAS, type AnalysisOptions, type AnalysisResult, attachVideo, countAnalyses, deleteAnalysis, findSummary, getAnalysis, getFile, getSummary, Gone, listAnalyses, momentOf,
  onChange, recordedAt, renameAnalysis, runOfVideo, saveAnalysis, scoreAgain, setRecorded, tieToRun, videosOfRun, whenRecorded,
} from '@isostride/core/motion';
import { videosByDay } from '@/app/motion/days';
import { dirHandle, MemDir } from '../support/memFolder';
import { rowFor, syntheticRun } from '../support/synthetic';

const OPTIONS: AnalysisOptions = { heightCm: 178, side: 'auto', view: 'auto', step: 1, from: 0, to: null, depth: false, strobe: false };
/** What an analysis gives, as small as the store needs it. */
const result = (over: Partial<AnalysisResult> = {}, score = 80): AnalysisResult => ({
  report: {
    run: { analysis_duration_s: 4, cadence_spm: 176, avg_ground_contact_ms: 230, vertical_oscillation_cm: 8, avg_trunk_lean: 6, avg_overstride_cm: 20, slow_motion: [], camera_view: 'side' },
    evaluation: { overall_score: score, grade: 'B' },
  } as unknown as AnalysisResult['report'],
  poses: [{ index: 0, timestampMs: 0, x: [1.5, NaN], y: [2, 3], z: [0, 0], score: [1, 0] }], video: { width: 1920, height: 1080, codec: 'avc', fps: 60, seconds: 4 },
  thumbnail: new Blob(['small']), strobe: null, depth: null, backend: 'wasm', ...over,
});
const film = (name = 'run.MOV', text = 'a video') => ({ name, blob: new Blob([text]), recordedAt: '2026-11-20T07:10:00.000Z' });

function open() {
  const root = new MemDir('data'), handle = dirHandle(root);
  return { root, place: { folder: new BrowserFolder(handle), handle } };
}
/** The index of runs with an hour of running each, by id and start. */
const keepRuns = (place: { folder: BrowserFolder }, runs: Record<string, string>, seconds = 3600) => writeJson(place.folder, PATHS.runsIndex, {
  schemaVersion: 1, algorithmVersion: 1, runs: Object.entries(runs).map(([id, startTime]) => ({ ...rowFor(syntheticRun(10, () => ({ speed: 3 }))), id, startTime, duration: seconds, elapsed: seconds })),
});
/** From now on the folder takes so many texts more, and then is full. */
function room(folder: BrowserFolder, writes: number) {
  const write = folder.writeText.bind(folder);
  let left = writes;
  folder.writeText = async (path, text) => { if (left-- <= 0) throw new DOMException('full', 'QuotaExceededError'); return write(path, text); };
  return () => { folder.writeText = write; };
}
const inside = (root: MemDir, id: string) => [...((root.entriesMap.get('.isostride') as MemDir).entriesMap.get('motion') as MemDir).entriesMap.get(id) instanceof MemDir
  ? (((root.entriesMap.get('.isostride') as MemDir).entriesMap.get('motion') as MemDir).entriesMap.get(id) as MemDir).entriesMap.keys() : []].sort();

describe('Analyses kept in the folder', () => {
  it('An analysis is kept with its video beside the data of the app', async () => {
    const { root, place } = open();
    const { id, videoKept } = await saveAnalysis(place, film(), OPTIONS, result({ strobe: new Blob(['whole run']) }));
    expect(videoKept).toBe(true);
    expect(inside(root, id)).toEqual(['analysis.json', 'strobe.png', 'summary.json', 'thumbnail.webp', 'video.mov']);
    const [summary] = await listAnalyses(place);
    expect(summary).toMatchObject({ id, name: 'run', score: 80, cadence: 176, contactMs: 230, view: 'side', hasVideo: true, video: 'video.mov', recordedAt: '2026-11-20T07:10:00.000Z', bytes: 16 });
    expect(await (await getFile(place, id, 'video'))!.text()).toBe('a video');
    expect(await getFile(place, id, 'depth')).toBeUndefined();
    expect((await getAnalysis(place, id))!.poses[0].x[0]).toBe(1.5);
    expect(await countAnalyses(place.folder)).toBe(1);
  });

  it('An analysis renamed while its video is written keeps the name and the run', async () => {
    const { place } = open();
    let id = '';
    const slow = { ...film(), blob: new Blob(['a video']) };
    const bytes = slow.blob.arrayBuffer.bind(slow.blob);
    slow.blob.arrayBuffer = async () => {
      [{ id }] = await listAnalyses(place);
      await renameAnalysis(place, id, 'Tempo on the track');
      await tieToRun(place, id, '20261120-0700');
      return bytes();
    };
    await saveAnalysis(place, slow, OPTIONS, result());
    expect(await getSummary(place, id)).toMatchObject({ name: 'Tempo on the track', runId: '20261120-0700', hasVideo: true });
  });

  it('Analyses made are scored again by the ranges set, with their measurements, names and runs as they were', async () => {
    const { place } = open();
    const made = result();
    made.report.charts = { rows: Array.from({ length: 12 }, (_, f) => ({ f, t: f / 60, trk: 6 })) } as unknown as AnalysisResult['report']['charts'];
    const { id } = await saveAnalysis(place, film(), OPTIONS, made), told = vi.fn();
    await renameAnalysis(place, id, 'Tempo on the track');
    const before = (await getSummary(place, id))!, stop = onChange(told);
    const score = async (own: Record<string, number>) => { const n = await scoreAgain(place, own); return [n, (await getSummary(place, id))!.score] as const; };
    // Everything but the rhythm out of the count, and then the cadence of 176 too low by all of the way to nothing
    const only = Object.fromEntries(Object.keys(AREAS).filter(a => a !== 'Cadence').map(a => [`weight.${a}`, 0]));
    expect(await score(only)).toEqual([1, 100]);
    expect(await score({ ...only, 'cadence.from': 198, 'cadence.to': 205 })).toEqual([1, 0]);
    expect(told).toHaveBeenCalledTimes(2);
    expect(await score({ ...only, 'cadence.from': 198, 'cadence.to': 205 })).toEqual([0, 0]);
    expect(told).toHaveBeenCalledTimes(2);
    const { score: _, grade: __, measuredAt: ___, ...same } = before, after = (await getSummary(place, id))!, analysis = (await getAnalysis(place, id))!;
    expect(after).toMatchObject(same);
    expect(after.measuredAt).toBeGreaterThanOrEqual(before.measuredAt!);
    expect(analysis.options.score).toMatchObject({ 'cadence.from': 198 });
    expect(analysis.report.run).toEqual(made.report.run);
    expect(analysis.report.evaluation.categories.filter(c => c.weight > 0).map(c => c.name_en)).toEqual(['Cadence']);
    stop();
  });

  it('An analysis that got 50 points for nothing has no score in the list, nor on the calendar', async () => {
    const { place } = open();
    const none = result({}, 50), half = result({}, 50);
    Object.assign(none.report.evaluation, { grade: 'C', categories: [{ weight: 0, score: 50 }] });
    Object.assign(half.report.evaluation, { categories: [{ weight: 1, score: 50 }] });
    for (const [name, r] of [['none', none], ['half', half]] as const) {
      const { id } = await saveAnalysis(place, film(`${name}.MOV`), OPTIONS, r);
      // As the version before wrote it
      await writeJson(place.folder, `${PATHS.motion}/${id}/summary.json`, { ...(await getSummary(place, id)), score: 50 });
    }
    expect(Object.fromEntries((await listAnalyses(place)).map(a => [a.name, a.score]))).toEqual({ none: null, half: 50 });
    expect(Object.fromEntries([...(await videosByDay(place)).values()].flat().map(v => [v.name, v.score]))).toEqual({ none: null, half: 50 });
  });

  it('No room for the video: the results stay, and the video can be put back', async () => {
    const { root, place } = open();
    const full = film();
    full.blob.arrayBuffer = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    const { id, videoKept } = await saveAnalysis(place, full, OPTIONS, result());
    expect(videoKept).toBe(false);
    expect(await getSummary(place, id)).toMatchObject({ hasVideo: false, video: null, bytes: 0 });
    expect(inside(root, id)).not.toContain('video.mov');
    await attachVideo(place, id, new File(['a video'], 'run.mov'));
    expect(await getSummary(place, id)).toMatchObject({ hasVideo: true, video: 'video.mov', bytes: 7 });
  });

  it('A video the list could not be told of is not left in the folder', async () => {
    const { root, place } = open(), done = room(place.folder, 2);   // the analysis and its summary
    const { id, videoKept } = await saveAnalysis(place, film(), OPTIONS, result());
    done();
    expect(videoKept).toBe(false);
    expect(inside(root, id)).not.toContain('video.mov');
    expect(await getSummary(place, id)).toMatchObject({ hasVideo: false, bytes: 0 });
    const full = room(place.folder, 0);
    await expect(attachVideo(place, id, new File(['a video'], 'run.mov'))).rejects.toThrow('full');
    full();
    expect(inside(root, id)).not.toContain('video.mov');
  });

  it('Wherever the disk gets full while it is measured or scored again, the list and the page tell the same', async () => {
    for (const writes of [0, 1, 2]) for (const by of ['measured', 'scored']) {
      const { place } = open(), { id } = await saveAnalysis(place, film(), OPTIONS, result());
      const page = (await getAnalysis(place, id))!;
      if (by === 'scored') await writeJson(place.folder, `${PATHS.motion}/${id}/analysis.json`, { ...page, report: { ...page.report, charts: { rows: [] } } });
      const done = room(place.folder, writes);
      await expect(by === 'measured' ? saveAnalysis(place, null, { ...OPTIONS, heightCm: 180 }, result({}, 91), id) : scoreAgain(place, { 'cadence.from': 178 })).rejects.toThrow('full');
      done();
      const { report, options } = (await getAnalysis(place, id))!;
      for (const s of [(await listAnalyses(place))[0], await findSummary(place, id)]) {
        expect([s!.score, s!.heightCm]).toEqual([report.evaluation.overall_score, options.heightCm]);
        expect(s).toMatchObject({ name: 'run', hasVideo: true });
        expect(s).not.toHaveProperty('unsettled');
      }
      // Once there is room it is whole again
      await renameAnalysis(place, id, 'Mine');
      expect(await getSummary(place, id)).toMatchObject({ name: 'Mine', score: report.evaluation.overall_score });
      expect(await getSummary(place, id)).not.toHaveProperty('unsettled');
    }
  });

  it('The list goes by the day of the recording, and by that of the analysis where it is not known', async () => {
    const { place } = open();
    for (const [name, recordedAt, createdAt] of [['May', '2026-05-10T10:00:00.000Z', '2026-11-20'], ['none', null, '2026-11-15'], ['November', '2026-11-18T10:00:00.000Z', '2026-11-19']] as const) {
      const { id } = await saveAnalysis(place, { ...film(name), recordedAt }, OPTIONS, result());
      await writeJson(place.folder, `${PATHS.motion}/${id}/summary.json`, { ...await getSummary(place, id), createdAt: Date.parse(createdAt) });
    }
    expect((await listAnalyses(place)).map(a => a.name)).toEqual(['November', 'none', 'May']);
  });

  it('Results that cannot be written leave nothing behind', async () => {
    const { place } = open();
    const thumbnail = new Blob(['small']);
    thumbnail.arrayBuffer = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    await expect(saveAnalysis(place, film(), OPTIONS, result({ thumbnail }))).rejects.toThrow('full');
    expect(await listAnalyses(place)).toEqual([]);
    expect(await countAnalyses(place.folder)).toBe(0);
  });

  it('Measured anew it keeps its name, day, run and video, and one deleted meanwhile does not come back', async () => {
    const { place } = open();
    const { id } = await saveAnalysis(place, film(), { ...OPTIONS, depth: true }, result({ depth: new Blob(['far']), strobe: new Blob(['whole run']) }));
    await renameAnalysis(place, id, 'Mine');
    await tieToRun(place, id, null);
    const before = await getSummary(place, id);
    await saveAnalysis(place, null, { ...OPTIONS, depth: true, heightCm: 180 }, result({}, 91), id);
    expect(await getSummary(place, id)).toMatchObject({ name: 'Mine', runId: null, createdAt: before!.createdAt, score: 91, heightCm: 180, hasVideo: true, bytes: 10 });
    expect(await getFile(place, id, 'depth')).toBeDefined();
    expect(await getFile(place, id, 'strobe')).toBeUndefined();
    await deleteAnalysis(place, id);
    await expect(saveAnalysis(place, null, OPTIONS, result(), id)).rejects.toBeInstanceOf(Gone);
    expect(await listAnalyses(place)).toEqual([]);
  });

  it('One that cannot be read leaves the others shown, and every change is told', async () => {
    const { place } = open();
    const told = vi.fn(), stop = onChange(told);
    const { id } = await saveAnalysis(place, film(), OPTIONS, result());
    expect(told).toHaveBeenCalled();
    const list = place.folder.readText.bind(place.folder);
    await place.folder.writeText(`${PATHS.motion}/away/summary.json`, '{}');
    place.folder.readText = async path => { if (path.includes('away')) throw new DOMException('away', 'NotReadableError'); return list(path); };
    expect((await listAnalyses(place)).map(a => a.id)).toEqual([id]);
    stop();
  });

  it('One cut off while it was written is shown from what there is of it, and can be deleted', async () => {
    const { place } = open();
    const { id } = await saveAnalysis(place, film(), OPTIONS, result());
    await place.folder.remove(`${PATHS.motion}/${id}/summary.json`);
    expect(await listAnalyses(place)).toMatchObject([{ id, name: 'run', score: 80, hasVideo: true, video: 'video.mov' }]);
    expect(await findSummary(place, id)).toMatchObject({ bytes: 7 });
    expect((await findSummary(place, id))!.damaged).toBeUndefined();
    // Its video is played, and it is measured again, as any other
    expect(await (await getFile(place, id, 'video'))!.text()).toBe('a video');
    await saveAnalysis(place, null, OPTIONS, result({}, 70), id);
    expect(await getSummary(place, id)).toMatchObject({ score: 70, hasVideo: true, video: 'video.mov', bytes: 7 });
    await place.folder.writeText(`${PATHS.motion}/${id}/summary.json`, '{"id":');
    // Named, it is whole again
    await renameAnalysis(place, id, 'Mine');
    expect(await getSummary(place, id)).toMatchObject({ name: 'Mine', score: 70, video: 'video.mov' });
    // Neither of its files can be read
    for (const file of ['summary', 'analysis']) await place.folder.writeText(`${PATHS.motion}/${id}/${file}.json`, '{"id":');
    expect(await listAnalyses(place)).toMatchObject([{ id, damaged: true, createdAt: expect.closeTo(Date.now(), -5) }]);
    await deleteAnalysis(place, id);
    expect(await listAnalyses(place)).toEqual([]);
    expect(await findSummary(place, id)).toBeNull();
  });

  it('A folder that went away is not an empty one', async () => {
    let there = true;
    const handle = dirHandle(new MemDir('data'), () => there), place = { folder: new BrowserFolder(handle), handle };
    const { id } = await saveAnalysis(place, film(), OPTIONS, result());
    there = false;
    place.folder.forgetAll();
    await expect(listAnalyses(place)).rejects.toThrow();
    await expect(findSummary(place, id)).rejects.toThrow();
  });

  it('Two changes at once are both kept, also while it is measured anew', async () => {
    const { place } = open();
    const { id } = await saveAnalysis(place, film(), OPTIONS, result());
    await Promise.all([tieToRun(place, id, '20261120-0700'), renameAnalysis(place, id, 'Mine')]);
    expect(await getSummary(place, id)).toMatchObject({ name: 'Mine', runId: '20261120-0700' });
    const thumbnail = new Blob(['small']), bytes = thumbnail.arrayBuffer.bind(thumbnail);
    thumbnail.arrayBuffer = async () => { await renameAnalysis(place, id, 'Meanwhile'); return bytes(); };
    await saveAnalysis(place, null, OPTIONS, result({ thumbnail }, 91), id);
    expect(await getSummary(place, id)).toMatchObject({ name: 'Meanwhile', runId: '20261120-0700', score: 91 });
  });

  it('While a new one is written it is never shown as damaged', async () => {
    const { place } = open(), seen: boolean[] = [];
    const thumbnail = new Blob(['small']), bytes = thumbnail.arrayBuffer.bind(thumbnail);
    thumbnail.arrayBuffer = async () => { seen.push(...(await listAnalyses(place)).map(a => !!a.damaged)); return bytes(); };
    await saveAnalysis(place, film(), OPTIONS, result({ thumbnail }));
    expect(seen).toEqual([false]);
  });

  it('Kept but for the last word on its video, it is not to be written once more', async () => {
    const { place } = open(), write = place.folder.writeText.bind(place.folder);
    let summaries = 0;
    place.folder.writeText = async (path, text) => { if (path.endsWith('summary.json') && ++summaries > 1) throw new DOMException('full', 'QuotaExceededError'); return write(path, text); };
    expect(await saveAnalysis(place, film(), OPTIONS, result())).toMatchObject({ videoKept: false });
    expect(await listAnalyses(place)).toHaveLength(1);
  });

  it('Measured anew without room for it, it stays as it was', async () => {
    const { place } = open();
    const { id } = await saveAnalysis(place, film(), OPTIONS, result({ strobe: new Blob(['before']) }));
    const strobe = new Blob(['after']);
    strobe.arrayBuffer = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    await expect(saveAnalysis(place, null, OPTIONS, result({ strobe }, 91), id)).rejects.toThrow('full');
    expect(await getSummary(place, id)).toMatchObject({ score: 80 });
    expect((await getAnalysis(place, id))!.report.evaluation.overall_score).toBe(80);
    expect(await (await getFile(place, id, 'strobe'))!.text()).toBe('before');
  });

  it('One deleted in another tab is not brought back by its video or by new pictures', async () => {
    const { place } = open();
    const { id } = await saveAnalysis(place, film(), OPTIONS, result());
    await deleteAnalysis(place, id);
    await expect(attachVideo(place, id, new File(['a video'], 'run.mov'))).rejects.toThrow();
    expect(await countAnalyses(place.folder)).toBe(0);
    const again = await saveAnalysis(place, film(), OPTIONS, result()), thumbnail = new Blob(['small']);
    const bytes = thumbnail.arrayBuffer.bind(thumbnail);
    thumbnail.arrayBuffer = async () => { await deleteAnalysis(place, again.id); return bytes(); };
    await expect(saveAnalysis(place, null, OPTIONS, result({ thumbnail }), again.id)).rejects.toBeInstanceOf(Gone);
    expect(await countAnalyses(place.folder)).toBe(0);
  });
});

/** The metadata of a movie: the names of its maker's choice, and their values. */
function metadata(values: Record<string, string>, before: number[] = []): number[] {
  const box = (name: string | number, body: number[]) => {
    const head = new DataView(new ArrayBuffer(8));
    head.setUint32(0, 8 + body.length);
    if (typeof name === 'number') head.setUint32(4, name); else [...name].forEach((c, i) => head.setUint8(4 + i, c.charCodeAt(0)));
    return [...new Uint8Array(head.buffer), ...body];
  };
  const text = (t: string) => [...new TextEncoder().encode(t)], names = Object.keys(values);
  return [...before, ...box('hdlr', Array(24).fill(0)), ...box('keys', [0, 0, 0, 0, 0, 0, 0, names.length, ...names.flatMap(n => box('mdta', text(n)))]),
    ...box('ilst', names.flatMap((n, i) => box(i + 1, box('data', [0, 0, 0, 1, 0, 0, 0, 0, ...text(values[n])]))))];
}

/** A movie file: a head, other boxes and the movie header with its time. */
function movie(seconds: number, { long = false, version = 0, lasts = 0, meta = metadata({ 'com.apple.quicktime.make': 'Apple' }) } = {}): Blob {
  const box = (name: string, body: Uint8Array) => {
    const head = new DataView(new ArrayBuffer(long && name === 'mdat' ? 16 : 8));
    head.setUint32(0, head.byteLength === 16 ? 1 : 8 + body.length);
    [...name].forEach((c, i) => head.setUint8(4 + i, c.charCodeAt(0)));
    if (head.byteLength === 16) head.setBigUint64(8, BigInt(16 + body.length));
    return new Uint8Array([...new Uint8Array(head.buffer), ...body]);
  };
  const time = new DataView(new ArrayBuffer(100));
  time.setUint8(0, version);
  if (version) time.setBigUint64(4, BigInt(seconds)); else time.setUint32(4, seconds);
  time.setUint32(version ? 20 : 12, 1000);
  if (version) time.setBigUint64(24, BigInt(lasts * 1000)); else time.setUint32(16, lasts * 1000);
  return new Blob([box('ftyp', new Uint8Array(12)), box('mdat', new Uint8Array(500)), box('moov', new Uint8Array([...box('free', new Uint8Array(4)), ...box('mvhd', new Uint8Array(time.buffer)),
    ...box('meta', new Uint8Array(meta))]))]);
}
const SINCE_1904 = 2_082_844_800, FILMED = '2026-11-20T07:10:00.000Z', stamp = Date.parse(FILMED) / 1000 + SINCE_1904;

describe('Video tied to its run', () => {
  it('The file says when it was recorded', async () => {
    for (const kind of [{}, { long: true }, { version: 1 }]) expect(await recordedAt(movie(stamp, kind))).toBe(FILMED);
    // Nothing written, the start of the clock, a day to come, no movie at all
    for (const none of [movie(0), movie(SINCE_1904), movie(4_294_967_295), new Blob([]), new Blob(['no movie at all, only text'])]) expect(await recordedAt(none)).toBeNull();
  });

  it('Android writes when the recording ended: the length of the video is taken off', async () => {
    for (const version of [0, 1]) {
      expect(await recordedAt(movie(stamp + 120, { version, lasts: 120, meta: metadata({ 'com.android.version': '16' }) }))).toBe(FILMED);
      expect(await recordedAt(movie(stamp, { version, lasts: 120 }))).toBe(FILMED);
    }
  });

  it('An iPhone names the time of the recording, which stays when the video is trimmed or exported', async () => {
    const file = (value: string, before: number[]) => movie(stamp + 200_000, { meta: metadata({ 'com.apple.quicktime.make': 'Apple', 'com.apple.quicktime.creationdate': value }, before) });
    // A MOV, and an MP4 with the version before the boxes
    for (const before of [[], [0, 0, 0, 0]]) expect(await recordedAt(file('2026-11-20T08:10:00+0100', before))).toBe(FILMED);
    expect(await recordedAt(file('yesterday', []))).toBe('2026-11-22T14:43:20.000Z');
  });

  it('A second recording begun within the run by mistake does not hide it', async () => {
    const folder = await withRuns(), index = (await readJson<{ runs: object[] }>(folder, PATHS.runsIndex))!;
    await writeJson(folder, PATHS.runFile('short'), { id: 'short', startTime: '2026-11-20T07:05:00.000Z', elapsed: 60, samples: { t: [0, 60], values: {} } });
    await writeJson(folder, PATHS.runsIndex, { ...index, runs: [...index.runs, { id: 'short', startTime: '2026-11-20T07:05:00.000Z', duration: 60, distance: 100 }] });
    expect(await runOfVideo(folder, '2026-11-20T07:10:20.000Z', 5)).toMatchObject({ runId: 'a', at: 620 });
    expect(await runOfVideo(folder, '2026-11-20T07:05:20.000Z', 5)).toMatchObject({ runId: 'short', at: 20 });
  });

  const withRuns = async () => (await runsAndPlace()).folder;
  async function runsAndPlace() {
    const { place } = open(), { folder } = place;
    // Two runs of an hour; the cadence is the minute, the watch writes 0 where the runner stands
    for (const [id, startTime] of [['a', '2026-11-20T07:00:00.000Z'], ['b', '2026-11-20T17:00:00.000Z']]) {
      const t = Array.from({ length: 3600 }, (_, i) => i);
      await writeJson(folder, PATHS.runFile(id), { id, startTime, elapsed: 3600, samples: { t, values: { cadence: t.map(s => s % 5 === 0 ? 0 : 160 + Math.floor(s / 60)), groundContactTime: t.map(() => null) } } });
    }
    await writeJson(folder, PATHS.runsIndex, { schemaVersion: 1, runs: [{ id: 'a', startTime: '2026-11-20T07:00:00.000Z', duration: 3500, distance: 9000 }, { id: 'b', startTime: '2026-11-20T17:00:00.000Z', duration: 3500, distance: 9000, title: 'Easy' }] });
    return { folder, place };
  }

  it('The run going on when the video was recorded is found, with what the watch measured then', async () => {
    const folder = await withRuns();
    expect(await readJson(folder, PATHS.runsIndex)).not.toBeNull();
    const found = await runOfVideo(folder, '2026-11-20T07:10:20.000Z', 5);
    expect(found).toMatchObject({ runId: 'a', at: 620, cadence: 170, contactMs: null });
    // The part analysed starts two minutes into the video
    expect(await runOfVideo(folder, '2026-11-20T07:10:20.000Z', 5, 120)).toMatchObject({ at: 740, cadence: 172 });
    for (const outside of ['2026-11-20T06:59:00.000Z', '2026-11-20T09:00:00.000Z', null]) expect(await runOfVideo(folder, outside, 5)).toBeNull();
  });

  it('A run chosen by hand is shown also when the video is not from within it', async () => {
    const folder = await withRuns();
    expect(await momentOf(folder, 'b', '2026-11-20T07:10:20.000Z', 5)).toMatchObject({ runId: 'b', title: 'Easy', at: null, cadence: null });
    expect(await momentOf(folder, 'gone', FILMED, 5)).toBeNull();
  });

  it('In the calendar a video is on the day of its recording, else of its run, and one with neither on none', async () => {
    const { folder, place } = await runsAndPlace();
    const add = async (name: string, recordedAt: string | null, runId?: string, over: Partial<AnalysisResult> = {}) => {
      const { id } = await saveAnalysis(place, { ...film(name), recordedAt }, OPTIONS, result(over));
      if (runId) await tieToRun(place, id, runId);
    };
    await add('later', '2026-11-22T12:30:00.000Z');
    await add('earlier', '2026-11-22T12:10:00.000Z');
    await add('of its run', null, 'a');
    await add('its own day first', '2026-11-22T12:40:00.000Z', 'a');
    await add('no day', null);
    await add('run that is gone', null, 'gone');
    const { report } = result();
    await add('no steps', '2026-11-23T12:00:00.000Z', undefined, { report: { ...report, run: { ...report.run, cadence_spm: null } } });
    expect((await folder.list(PATHS.motion)).length).toBe(7);
    const days = [...await videosByDay(place)].map(([day, all]) => [day, all.map(v => [v.name, v.score])]);
    expect(days).toEqual([
      ['2026-11-20', [['of its run', 80]]], ['2026-11-22', [['earlier', 80], ['later', 80], ['its own day first', 80]]], ['2026-11-23', [['no steps', null]]],
    ]);
  });

  it('The runner says when it was recorded: a time, a day alone or not known, which stays when it is measured again', async () => {
    const { place } = open(), run = 'a';
    await keepRuns(place, { a: '2026-11-20T07:00:00.000Z' });
    const { id } = await saveAnalysis(place, { ...film(), recordedAt: null }, OPTIONS, result()), days = async () => [...(await videosByDay(place)).keys()];
    expect(await days()).toEqual([]);
    // A day alone places it, and claims no moment of a run
    await setRecorded(place, id, '2026-11-20');
    await saveAnalysis(place, null, OPTIONS, result(), id);
    expect(await getSummary(place, id)).toMatchObject({ recordedAt: null, recordedDay: '2026-11-20' });
    expect([await days(), await videosOfRun(place, run)]).toEqual([['2026-11-20'], []]);
    await setRecorded(place, id, '2026-11-20T07:20:00.000Z');
    await saveAnalysis(place, null, OPTIONS, result(), id);
    const timed = (await getSummary(place, id))!;
    expect([timed.recordedAt, timed.recordedDay, whenRecorded(timed)]).toEqual(['2026-11-20T07:20:00.000Z', undefined, '2026-11-20T07:20:00.000Z']);
    expect(await videosOfRun(place, run)).toHaveLength(1);
    await setRecorded(place, id, null);
    expect([await days(), whenRecorded((await getSummary(place, id))!)]).toEqual([[], null]);
  });

  it('The videos of a run are those recorded within it and those tied to it, but none tied elsewhere', async () => {
    const { place } = open();
    await keepRuns(place, { a: '2026-11-20T07:00:00.000Z', b: '2026-11-22T07:00:00.000Z' });
    const add = async (name: string, recordedAt: string | null, runId?: string | null) => {
      const { id } = await saveAnalysis(place, { ...film(name), recordedAt }, OPTIONS, result());
      if (runId !== undefined) await tieToRun(place, id, runId);
    };
    await add('within', '2026-11-20T07:10:00.000Z');
    await add('at its end', '2026-11-20T08:00:00.000Z');
    await add('after it', '2026-11-20T08:00:01.000Z');
    await add('no time', null);
    await add('tied by hand', null, 'a');
    await add('tied to another', '2026-11-20T07:20:00.000Z', 'b');
    await add('tied to none', '2026-11-20T07:20:00.000Z', null);
    expect((await videosOfRun(place, 'a')).map(v => v.name).sort()).toEqual(['at its end', 'tied by hand', 'within']);
  });

  it('A video leads from the run that holds its values: by where its analysed part begins, and of two at once the one begun later', async () => {
    const { place } = open(), names = async (run: string) => (await videosOfRun(place, run)).map(v => v.name).sort();
    await keepRuns(place, { long: '2026-11-20T07:00:00.000Z', late: '2026-11-20T07:30:00.000Z' });
    const { id } = await saveAnalysis(place, { ...film('begun before it'), recordedAt: '2026-11-20T06:59:58.000Z' }, { ...OPTIONS, from: 5 }, result());
    await saveAnalysis(place, { ...film('in both'), recordedAt: '2026-11-20T07:40:00.000Z' }, OPTIONS, result());
    expect([await names('long'), await names('late')]).toEqual([['begun before it'], ['in both']]);
    // Tied to none, and then to the one of its time again
    await tieToRun(place, id, null);
    expect(await names('long')).toEqual([]);
    await tieToRun(place, id, undefined);
    expect(await names('long')).toEqual(['begun before it']);
    expect(await getSummary(place, id)).not.toHaveProperty('runId');
  });
});

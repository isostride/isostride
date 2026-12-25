import { describe, expect, it, vi } from 'vitest';
import { BrowserFolder, PATHS, readJson, writeJson } from '@isostride/core/fs';
import {
  type AnalysisOptions, type AnalysisResult, attachVideo, countAnalyses, deleteAnalysis, getAnalysis, getFile, getSummary, Gone, listAnalyses, momentOf,
  onChange, recordedAt, renameAnalysis, runOfVideo, saveAnalysis, tieToRun,
} from '@isostride/core/motion';
import { dirHandle, MemDir } from '../support/memFolder';

const OPTIONS: AnalysisOptions = { heightCm: 178, segments: {}, side: 'auto', view: 'auto', step: 1, from: 0, to: null, depth: false, strobe: false };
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
    await place.folder.writeText(`${PATHS.motion}/broken/summary.json`, '{"id":');
    expect((await listAnalyses(place)).map(a => a.id)).toEqual([id]);
    stop();
  });
});

/** A movie file: a head, other boxes and the movie header with its time. */
function movie(seconds: number, { long = false, version = 0 } = {}): Blob {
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
  return new Blob([box('ftyp', new Uint8Array(12)), box('mdat', new Uint8Array(500)), box('moov', new Uint8Array([...box('free', new Uint8Array(4)), ...box('mvhd', new Uint8Array(time.buffer))]))]);
}
const SINCE_1904 = 2_082_844_800, FILMED = '2026-11-20T07:10:00.000Z', stamp = Date.parse(FILMED) / 1000 + SINCE_1904;

describe('Video tied to its run', () => {
  it('The file says when it was recorded', async () => {
    for (const kind of [{}, { long: true }, { version: 1 }]) expect(await recordedAt(movie(stamp, kind))).toBe(FILMED);
    // Nothing written, the start of the clock, a day to come, no movie at all
    for (const none of [movie(0), movie(SINCE_1904), movie(4_294_967_295), new Blob([]), new Blob(['no movie at all, only text'])]) expect(await recordedAt(none)).toBeNull();
  });

  async function withRuns() {
    const { place: { folder } } = open();
    // Two runs of an hour; the cadence is the minute, the watch writes 0 where the runner stands
    for (const [id, startTime] of [['a', '2026-11-20T07:00:00.000Z'], ['b', '2026-11-20T17:00:00.000Z']]) {
      const t = Array.from({ length: 3600 }, (_, i) => i);
      await writeJson(folder, PATHS.runFile(id), { id, startTime, elapsed: 3600, samples: { t, values: { cadence: t.map(s => s % 5 === 0 ? 0 : 160 + Math.floor(s / 60)), groundContactTime: t.map(() => null) } } });
    }
    await writeJson(folder, PATHS.runsIndex, { schemaVersion: 1, runs: [{ id: 'a', startTime: '2026-11-20T07:00:00.000Z', duration: 3500, distance: 9000 }, { id: 'b', startTime: '2026-11-20T17:00:00.000Z', duration: 3500, distance: 9000, title: 'Easy' }] });
    return folder;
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
});

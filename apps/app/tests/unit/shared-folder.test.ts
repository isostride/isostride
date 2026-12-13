import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserFolder, FolderBusy, LOCK_FOR, PATHS, markOutside, readJson, readOutside, withFolderLock, writeJson, type DataFolder } from '@isostride/core/fs';
import { MemDir, dirHandle } from '../support/memFolder';

/**
 * One folder open in the app and in the MCP server at once (core/fs/shared): what is computed is written by one at a time, and the app
 * writes the runner's files over what they hold now, not over what it read before the server changed them.
 */
const memory = (): DataFolder & { files: Map<string, string> } => {
  const files = new Map<string, string>();
  return { name: 'mem', files, readText: async (p: string) => files.get(p) ?? null, writeText: async (p: string, t: string) => { files.set(p, t); }, remove: async (p: string) => { files.delete(p); } } as unknown as DataFolder & { files: Map<string, string> };
};
afterEach(() => { vi.useRealTimers(); });

describe('A folder shared with the MCP server', () => {
  it('Two that write what is computed do so one after the other', async () => {
    vi.useFakeTimers();
    const folder = memory();
    const order: string[] = [];
    const job = (by: 'app' | 'server', ms: number) => withFolderLock(folder, by, async () => { order.push(`${by} starts`); await new Promise((r) => setTimeout(r, ms)); order.push(`${by} ends`); });
    const both = Promise.all([job('app', 25_000), job('server', 100)]);
    await vi.runAllTimersAsync();
    await both;
    // Whichever came first, none starts before the other ends; nothing is left of the lock.
    expect([order[0].split(' ')[0], order[2].split(' ')[0]].sort()).toEqual(['app', 'server']);
    expect(order[1]).toBe(order[0].replace('starts', 'ends'));
    expect(folder.files.has(PATHS.lock)).toBe(false);
  });

  it('One that waits only so long is told the folder is busy, and a lock left behind gives way', async () => {
    vi.useFakeTimers({ now: 1_000_000 });
    const folder = memory();
    await writeJson(folder, PATHS.lock, { by: 'app', id: 'app-x', until: Date.now() + LOCK_FOR });
    const busy = expect(withFolderLock(folder, 'server', async () => 'done', 1000)).rejects.toThrow(FolderBusy);
    await vi.advanceTimersByTimeAsync(2000);
    await busy;
    // The tab that held it was closed: its time runs out.
    const after = withFolderLock(folder, 'server', async () => 'done');
    await vi.advanceTimersByTimeAsync(LOCK_FOR + 1000);
    expect(await after).toBe('done');
  });

  it('The app does not wait for a lock its own page left behind when it was loaded again', async () => {
    const folder = memory();
    await writeJson(folder, PATHS.lock, { by: 'app', id: 'app-x', until: Date.now() + LOCK_FOR });
    expect(await withFolderLock(folder, 'app', async () => 'done', 200)).toBe('done');
    expect(folder.files.has(PATHS.lock)).toBe(false);
  });

  it('A job that fails lets go of the folder', async () => {
    const folder = memory();
    await expect(withFolderLock(folder, 'app', async () => { throw new Error('no'); })).rejects.toThrow('no');
    expect(folder.files.has(PATHS.lock)).toBe(false);
  });

  it('Each change of the server leaves a new marker', async () => {
    const folder = memory();
    expect(await readOutside(folder)).toBeNull();
    await markOutside(folder);
    const first = await readOutside(folder);
    await markOutside(folder);
    expect(first).not.toBeNull();
    expect(await readOutside(folder)).not.toBe(first);
  });

  it('What the runner entered is read as the folder holds it now, what is computed after the word of a change', async () => {
    const root = new MemDir();
    const app = new BrowserFolder(dirHandle(root));
    const index = PATHS.runsIndex;
    await app.writeText(PATHS.gear, '{"gear":[]}');
    await app.writeText(index, '{"runs":[]}');
    expect(await app.readText(PATHS.plan)).toBeNull();
    // Another program, with no word on the app's own channel: the files changed under it.
    const server = new BrowserFolder(dirHandle(root), 'another program');
    await server.writeText(PATHS.gear, '{"gear":[{"id":"g1"}]}');
    await server.writeText(PATHS.plan, '{"library":[]}');
    await server.writeText(index, '{"runs":[{"id":"r1"}]}');
    expect((await readJson<{ gear: unknown[] }>(app, PATHS.gear))?.gear).toHaveLength(1);
    expect(await app.readText(PATHS.plan)).toBe('{"library":[]}');
    expect(await app.readText(index)).toBe('{"runs":[]}');
    app.forgetAll();
    expect(await app.readText(index)).toBe('{"runs":[{"id":"r1"}]}');
  });
});

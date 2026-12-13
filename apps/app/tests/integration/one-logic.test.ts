import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BrowserFolder, PATHS } from '@isostride/core/fs';
import { importFolder } from '@isostride/core/pipeline';
import { addPlanned, EMPTY_PLAN, writePlan } from '@isostride/core/plan';
import { writeDayNote } from '@isostride/core/settings';
import { DiskFolder } from '../../../mcp/src/diskFolder';
import { FILES, TEST_DATA, makeDataFolder, recordMeasure } from '../support/fixtures';
import { MemDir, MemFile, dirHandle } from '../support/memFolder';

/**
 * ADR "Logic shared by the app and the MCP server": the same parts over the browser's folder, as the app has it, and over
 * the disk, as the server has it, leave the same files, byte for byte, of the same FIT files and the same entries.
 */
const bytes = (d: string | Uint8Array) => Buffer.from(d as Uint8Array).toString('base64');
const filesOf = (dir: MemDir, at = ''): Record<string, string> => Object.assign({}, ...[...dir.entriesMap].map(([name, e]) => (e instanceof MemDir ? filesOf(e, `${at}${name}/`) : { [at + name]: bytes((e as MemFile).data) })));

describe('One logic for the app and the server', () => {
  it('The same files come of the browser’s folder and of the disk', async () => {
    const names = [FILES.pace4, FILES.pace3, FILES.later];
    const disk = new DiskFolder((await makeDataFolder(names)).root);
    const root = new MemDir();
    const browser = new BrowserFolder(dirHandle(root));
    for (const n of names) await browser.writeBytes(`fit/${n}`, new Uint8Array(await fs.readFile(path.join(TEST_DATA, n))));
    const { file } = addPlanned(EMPTY_PLAN, '2026-11-12', { id: 'w', name: 'Easy', description: '', sport: 'run', sections: [{ kind: 'run', target: 'time', value: 1800 }] });
    for (const folder of [browser, disk]) {
      await writeDayNote(folder, '2026-11-09', 'Bad night');
      await writePlan(folder, file);
      expect((await importFolder(folder)).imported).toBe(3);
    }
    const ofBrowser = filesOf(root);
    const ofDisk: Record<string, string> = {};
    for (const e of await fs.readdir(disk.root, { withFileTypes: true, recursive: true })) if (e.isFile()) { const p = path.join(e.parentPath, e.name); ofDisk[path.relative(disk.root, p).split(path.sep).join('/')] = (await fs.readFile(p)).toString('base64'); }
    expect(Object.keys(ofDisk).length).toBeGreaterThan(8);
    // All but the data stamp, drawn anew at each writing on purpose (core/pipeline/cache).
    const differing = [...new Set([...Object.keys(ofBrowser), ...Object.keys(ofDisk)])].filter((p) => p !== PATHS.dataStamp && ofBrowser[p] !== ofDisk[p]).sort();
    await recordMeasure('appAndServerFilesDiffering', differing.length);
    expect(differing).toEqual([]);
    await fs.rm(disk.root, { recursive: true, force: true });
  });
});

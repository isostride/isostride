import { describe, expect, it } from 'vitest';
import { BrowserFolder, listFitFiles } from '@isostride/core/fs';
import { MemDir, MemFile, dirHandle } from '../support/memFolder';

/** Where the FIT files of a folder are looked for. */
describe('The FIT files of a folder', () => {
  it('Those in fit/ and those beside it, so that a fit/ made later takes no run away', async () => {
    const root = new MemDir('data'), folder = new BrowserFolder(dirHandle(root));
    for (const f of ['b.fit', 'a.FIT', 'notes.txt']) root.entriesMap.set(f, new MemFile('x'));
    expect(await listFitFiles(folder)).toEqual(['a.FIT', 'b.fit']);
    const fit = new MemDir('fit');
    fit.entriesMap.set('c.fit', new MemFile('x'));
    root.entriesMap.set('fit', fit);
    folder.forgetAll();
    expect(await listFitFiles(folder)).toEqual(['fit/c.fit', 'a.FIT', 'b.fit']);
  });
});

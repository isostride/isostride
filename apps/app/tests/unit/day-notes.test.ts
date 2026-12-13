import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PATHS, readJson, writeJson } from '@isostride/core/fs';
import { DAY_NOTE_MAX, parseDayNotes, readDayNotes, writeDayNote } from '@isostride/core/settings';
import { NodeFolder } from '../support/nodeFolder';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'day-notes-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('Notes of days', () => {
  it('One note a day, written over the one before, the other days kept; emptied, it is gone', async () => {
    const folder = new NodeFolder(path.join(dir, 'f'));
    expect(await readDayNotes(folder)).toEqual({});
    await writeDayNote(folder, '2026-12-13', '  Ill, a cold\n');
    await writeDayNote(folder, '2026-12-01', 'Travelling');
    expect(await writeDayNote(folder, '2026-12-13', 'Ill, a fever')).toEqual({ '2026-12-01': 'Travelling', '2026-12-13': 'Ill, a fever' });
    // In the order of their days: the Log reaches back to the first.
    expect(Object.keys(await readDayNotes(folder))).toEqual(['2026-12-01', '2026-12-13']);
    await writeDayNote(folder, '2026-12-01', '   ');
    expect(await readJson(folder, PATHS.dayNotes)).toMatchObject({ notes: { '2026-12-13': 'Ill, a fever' } });
    expect(await readDayNotes(folder)).toEqual({ '2026-12-13': 'Ill, a fever' });
  });

  it('What does not read is left out', async () => {
    expect(parseDayNotes(['x'])).toEqual({});
    expect(parseDayNotes({ 'a day': 'x', '2026-12-13': 5, '2026-12-14': ' ', '2026-12-15': 'x'.repeat(DAY_NOTE_MAX + 5) })).toEqual({ '2026-12-15': 'x'.repeat(DAY_NOTE_MAX) });
    const folder = new NodeFolder(path.join(dir, 'bad'));
    await writeJson(folder, PATHS.dayNotes, { notes: null });
    expect(await readDayNotes(folder)).toEqual({});
  });
});

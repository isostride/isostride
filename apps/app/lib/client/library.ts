'use client';

import { demoSupported } from './demoChoice';
import { inBrowserStorage } from './worker';

/**
 * The library in the browser (the runner's request of 30 Nov 2026: "czy da sie jakos zrobic aby aplikacja
 * dzialala pod safari?", then "chce abys za kazdym razem informowal gdzie leza dane"): where the browser
 * cannot open a folder on the disk (Safari, Firefox, every browser of an iPhone), the runner's FIT files are
 * copied into a folder of the browser's private storage (OPFS), which gives the same kind of handle as a
 * folder picked on the disk: every screen and the Processing Worker read it as they read any folder.
 * The files the runner picked stay where they are; the copy is the browser's, and leaves with its site data.
 */

/** The library's folder in the browser's private storage; its name is shown as the folder's. */
export const LIBRARY_FOLDER = 'IsoStride library';
const LIBRARY_KEY = 'isostride.library';

/** Whether this browser keeps the runner's data in its own storage: it cannot open a folder of the disk, and can write its private storage. */
export function librarySupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker !== 'function' && demoSupported();
}

/** Whether the library was started in this browser (files once added to it). */
export function libraryChosen(): boolean {
  try { return localStorage.getItem(LIBRARY_KEY) === '1'; } catch { return false; }
}

/** The library's folder, made when missing; the browser asked to keep it from clearing it by itself. */
export async function libraryFolder(): Promise<FileSystemDirectoryHandle> {
  const handle = inBrowserStorage(await (await navigator.storage.getDirectory()).getDirectoryHandle(LIBRARY_FOLDER, { create: true }));
  try { localStorage.setItem(LIBRARY_KEY, '1'); } catch { /* opened again from the Welcome screen */ }
  await navigator.storage.persist?.().catch(() => false);
  return handle;
}

/** The FIT files among those picked (a whole folder brings its other files too). */
export const fitOnly = (files: Iterable<File>): File[] => [...files].filter((f) => f.name.toLowerCase().endsWith('.fit'));

/**
 * Copies the FIT files picked into the library's fit/ folder: a file of the same name and size already there is
 * skipped (added twice), one of the same name but another size is kept beside it under a name of its own.
 * Returns how many were copied and skipped; the import then reads the new ones.
 */
export async function addToLibrary(handle: FileSystemDirectoryHandle, files: File[]): Promise<{ added: number; skipped: number }> {
  const fit = await handle.getDirectoryHandle('fit', { create: true });
  let added = 0;
  let skipped = 0;
  for (const file of fitOnly(files)) {
    let name = file.name;
    for (let n = 2; ; n++) {
      const there = await fit.getFileHandle(name).then((h) => h.getFile(), () => null);
      if (!there) break;
      if (there.size === file.size) { name = ''; break; }
      name = file.name.replace(/(\.fit)$/i, ` (${n})$1`);
    }
    if (!name) { skipped++; continue; }
    const w = await (await fit.getFileHandle(name, { create: true })).createWritable();
    await w.write(file);
    await w.close();
    added++;
  }
  return { added, skipped };
}

/** How the library stands in the browser: whether the browser keeps it from clearing it by itself, and the room it takes, bytes. */
export async function libraryStanding(): Promise<{ persisted: boolean; usage: number | null }> {
  const persisted = await navigator.storage.persisted?.().catch(() => false) ?? false;
  const usage = await navigator.storage.estimate?.().then((e) => e.usage ?? null, () => null) ?? null;
  return { persisted, usage };
}

/** The browser's name as the runner knows it, for the sentences that say where the data are. */
export function browserName(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  // The browsers' own names, the same in every language. i18n-ignore
  return /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
}

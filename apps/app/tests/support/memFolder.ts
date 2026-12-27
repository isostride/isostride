/** A folder in memory with the shape of the browser's File System Access API (FileSystemDirectoryHandle), for unit tests. */
const notFound = () => new DOMException('not found', 'NotFoundError');

export class MemFile {
  constructor(public data: string | Uint8Array = '') {}
  /** how many of the next reads find the file replaced since it was opened, as a browser says it; `onRead` runs in each read */
  replaced = 0;
  onRead: (() => Promise<void>) | null = null;
  async read(): Promise<string | Uint8Array> {
    const d = this.data;
    await this.onRead?.();
    if (this.replaced > 0) { this.replaced--; throw new DOMException('replaced', 'NotReadableError'); }
    return d;
  }
}
export class MemDir {
  entriesMap = new Map<string, MemDir | MemFile>();
  constructor(readonly name = 'root') {}
}
/** The calls made, by kind. */
export const calls: Record<string, number> = {};
const count = (k: string) => { calls[k] = (calls[k] ?? 0) + 1; };

function fileHandle(dir: MemDir, name: string) {
  return {
    kind: 'file' as const,
    name,
    async getFile() {
      count('getFile');
      const f = dir.entriesMap.get(name);
      if (!(f instanceof MemFile)) throw notFound();
      const d = f.data;
      return { name, size: typeof d === 'string' ? new TextEncoder().encode(d).length : d.length, text: async () => { const r = await f.read(); return typeof r === 'string' ? r : new TextDecoder().decode(r); }, arrayBuffer: async () => { const r = await f.read(); return (typeof r === 'string' ? new TextEncoder().encode(r) : r).buffer; } };
    },
    async createWritable() {
      count('createWritable');
      if (!dir.entriesMap.has(name)) throw notFound();
      let data: string | Uint8Array = '';
      return { write: async (d: string | Uint8Array | Blob) => { data = d instanceof Blob ? new Uint8Array(await d.arrayBuffer()) : d; }, close: async () => { const f = dir.entriesMap.get(name); if (f instanceof MemFile) f.data = data; else throw notFound(); }, abort: async () => {} };
    },
  };
}

export function dirHandle(dir: MemDir, alive: () => boolean = () => true): FileSystemDirectoryHandle {
  const h = {
    kind: 'directory' as const,
    name: dir.name,
    async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
      count('getDirectoryHandle');
      if (!alive()) throw notFound();
      let d = dir.entriesMap.get(name);
      if (!d && opts?.create) dir.entriesMap.set(name, (d = new MemDir(name)));
      if (!(d instanceof MemDir)) throw notFound();
      const parent = dir;
      return dirHandle(d, () => alive() && parent.entriesMap.get(name) === d);
    },
    async getFileHandle(name: string, opts?: { create?: boolean }) {
      count('getFileHandle');
      if (!alive()) throw notFound();
      if (!dir.entriesMap.has(name) && opts?.create) dir.entriesMap.set(name, new MemFile());
      if (!(dir.entriesMap.get(name) instanceof MemFile)) throw notFound();
      return fileHandle(dir, name);
    },
    async removeEntry(name: string) {
      count('removeEntry');
      if (!alive() || !dir.entriesMap.delete(name)) throw notFound();
    },
    async *entries() {
      count('entries');
      if (!alive()) throw notFound();
      for (const [name, e] of dir.entriesMap) yield [name, { kind: e instanceof MemDir ? 'directory' : 'file' }];
    },
  };
  return h as unknown as FileSystemDirectoryHandle;
}


import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { DataFolder, FolderEntry } from '@isostride/core/fs';

const missing = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '');

/**
 * The data folder on the disk of this computer: the same DataFolder the app has through the browser, so the same code
 * reads and writes it. A file is written beside its place and then moved into it, so the app open on the folder reads
 * the old one or the new one, never half of it; no path leads out of the folder.
 */
export class DiskFolder implements DataFolder {
  readonly root: string;
  constructor(root: string) {
    this.root = path.resolve(root);
  }

  get name(): string {
    return path.basename(this.root);
  }

  private at(p: string): string {
    const full = path.resolve(this.root, ...p.split('/').filter(Boolean));
    if (full !== this.root && !full.startsWith(this.root + path.sep)) throw new Error(`Outside the data folder: ${p}`);
    return full;
  }

  async list(p: string): Promise<FolderEntry[]> {
    try {
      return (await fs.readdir(this.at(p), { withFileTypes: true })).map((e) => ({ name: e.name, kind: e.isDirectory() ? 'directory' : 'file' }));
    } catch (e) {
      if (missing(e)) return [];
      throw e;
    }
  }

  async readBytes(p: string): Promise<Uint8Array> {
    return new Uint8Array(await fs.readFile(this.at(p)));
  }

  async readText(p: string): Promise<string | null> {
    try {
      return await fs.readFile(this.at(p), 'utf8');
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
  }

  private async write(p: string, data: string | Uint8Array): Promise<void> {
    const full = this.at(p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const beside = `${full}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      await fs.writeFile(beside, data);
      await fs.rename(beside, full);
    } catch (e) {
      await fs.rm(beside, { force: true });
      throw e;
    }
  }

  writeText(p: string, text: string): Promise<void> {
    return this.write(p, text);
  }

  writeBytes(p: string, bytes: Uint8Array): Promise<void> {
    return this.write(p, bytes);
  }

  async remove(p: string): Promise<void> {
    if (this.at(p) === this.root) throw new Error('The data folder itself is never removed');
    await fs.rm(this.at(p), { recursive: true, force: true });
  }
}

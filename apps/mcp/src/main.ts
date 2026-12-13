import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { APP_VERSION } from '@isostride/core/kernel';
import { seedDemo } from '@isostride/core/pipeline';
import { CorosAccount } from './coros';
import { DiskFolder } from './diskFolder';
import { createServer } from './server';

const USAGE = `IsoStride MCP server ${APP_VERSION}

  isostride-mcp --folder <path>   the IsoStride data folder (or ISOSTRIDE_FOLDER)
  isostride-mcp --demo            a demo runner in ~/.cache/isostride-demo, to try it on

It speaks the Model Context Protocol over its standard input and output: an agent starts it, not you.`;

/** Everything but the protocol goes to the error stream: one stray line on the output breaks the agent's connection. */
for (const way of ['log', 'info', 'debug', 'warn'] as const) console[way] = (...a: unknown[]) => console.error(...a);

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

async function folderOf(values: { folder?: string; demo?: boolean }): Promise<DiskFolder> {
  if (values.demo) {
    const folder = new DiskFolder(path.join(process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'isostride-demo'));
    await fs.mkdir(folder.root, { recursive: true, mode: 0o700 });
    // Made once, then only the days since added; whole, with its segments.
    while ((await seedDemo(folder, { part: 'more', lang: 'en' })).remaining);
    return folder;
  }
  const given = values.folder ?? process.env.ISOSTRIDE_FOLDER;
  if (!given) stop(`${USAGE}\n\nNo folder given.`);
  const at = given.replace(/^~(?=$|\/|\\)/, os.homedir());
  const stat = await fs.stat(at).catch(() => null);
  if (!stat?.isDirectory()) stop(`Not a folder: ${at}`);
  return new DiskFolder(at);
}

const { values } = (() => {
  try {
    return parseArgs({ options: { folder: { type: 'string', short: 'f' }, demo: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, version: { type: 'boolean', short: 'v' } } });
  } catch (e) {
    return stop(`${(e as Error).message}\n\n${USAGE}`);
  }
})();
if (values.help) { process.stdout.write(`${USAGE}\n`); process.exit(0); }
if (values.version) { process.stdout.write(`${APP_VERSION}\n`); process.exit(0); }

/** What is this computer's and not the data folder's: the COROS sign-in. */
const home = path.join(process.env.XDG_CONFIG_HOME || (process.platform === 'win32' && process.env.APPDATA) || path.join(os.homedir(), '.config'), 'isostride');
const folder = await folderOf(values);
const account = () => { try { return new CorosAccount(home, folder.root); } catch (e) { return stop((e as Error).message); } };
await createServer(folder, values.demo ? null : account()).connect(new StdioServerTransport());

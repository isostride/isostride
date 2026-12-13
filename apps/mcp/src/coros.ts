import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { CorosError, CorosMcp, authorizeUrl, corosFailure, discoverCoros, exchangeCode, pkcePair, randomToken, registerClient, revokeTokens, type CallTool, type CorosConnection, type ToolAnswer } from '@isostride/core/coros';
import { APP_VERSION } from '@isostride/core/kernel';
import { ToolError } from './workspace';

/**
 * The runner's COROS account as this server has it: signed in on COROS's own page, apart from the app's sign-in, which
 * stays in its browser (ADR "Logic shared by the app and the MCP server"). What COROS gave is kept in a file of the
 * runner's alone on this computer, never in the data folder, and no tool answers it.
 */
interface Kept {
  /** IsoStride's registrations with COROS, by the authorization server and the address it answers on */
  clients: Record<string, string>;
  /** the connected account of each data folder: two runners' folders on one computer have each their own */
  accounts: Record<string, CorosConnection>;
}

/** Where COROS's sign-in comes back on this computer; any free port when another server waits on this one. */
const PORT = 47_813;
/** How long the sign-in may take, and a call of COROS, ms. */
const SIGN_IN_TIMEOUT = 10 * 60_000;
const CALL_TIMEOUT = 60_000;
/** How often and how long another server's renewal is looked for, ms: it may have COROS's answer and not have kept it yet. */
const RENEWAL_LOOKS = 6;
const RENEWAL_LOOK = 250;
export const NOT_CONNECTED = 'COROS is not connected to this server: connect_coros starts the sign-in (the one made in the app stays in its browser).';

const escaped = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (title: string, text: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>IsoStride</title><body style="font:16px/1.5 system-ui;margin:15vh auto;max-width:32rem;padding:0 1rem;color-scheme:light dark"><h1 style="font-size:1.4rem">${escaped(title)}</h1><p>${escaped(text)}</p></body></html>`;

/** Questions to COROS asked once: their answers given again to a second pass over them. */
export function remembered(call: CallTool): CallTool {
  const answers = new Map<string, Promise<ToolAnswer>>();
  return (name, args) => {
    const key = JSON.stringify([name, args]);
    const known = answers.get(key) ?? call(name, args);
    answers.set(key, known);
    return known;
  };
}

export class CorosAccount {
  private readonly file: string;
  private waiting: { address: string; server: http.Server } | null = null;
  /** why the last sign-in did not end well, until the next */
  private failed: string | null = null;

  /**
   * @param home the directory of IsoStride's settings on this computer
   * @param root the data folder whose runner the account is
   */
  constructor(private readonly home: string, private readonly root: string, private readonly fetchFn: typeof fetch = fetch) {
    const at = path.resolve(home);
    if (at === path.resolve(root) || at.startsWith(path.resolve(root) + path.sep)) throw new Error(`The COROS sign-in is never kept in the data folder: ${at} is inside ${root}. Set XDG_CONFIG_HOME to a directory elsewhere.`);
    this.file = path.join(at, 'coros.json');
  }

  private async read(): Promise<Kept> {
    const text = await fs.readFile(this.file, 'utf8').catch((e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return '{}'; throw e; });
    let v: Partial<Kept> = {};
    try { v = JSON.parse(text) as Partial<Kept>; } catch { /* broken: as none, the next sign-in writes it anew */ }
    return { clients: v.clients ?? {}, accounts: v.accounts ?? {} };
  }

  /** Read as it is now and written whole, readable by its owner alone. */
  private async keep(change: (k: Kept) => void): Promise<void> {
    const kept = await this.read();
    change(kept);
    await fs.mkdir(this.home, { recursive: true, mode: 0o700 });
    const beside = `${this.file}.${randomToken().slice(0, 8)}.tmp`;
    await fs.writeFile(beside, JSON.stringify(kept, null, 2), { mode: 0o600 });
    await fs.rename(beside, this.file);
  }

  private async connection(): Promise<CorosConnection | null> {
    return (await this.read()).accounts[this.root] ?? null;
  }

  async status(): Promise<{ connected_since: string | null; sign_in_waits_at?: string; last_sign_in_failed?: string }> {
    const conn = await this.connection();
    return { connected_since: conn?.connectedAt.slice(0, 10) ?? null, ...(this.waiting ? { sign_in_waits_at: this.waiting.address } : {}), ...(this.failed && !conn ? { last_sign_in_failed: this.failed } : {}) };
  }

  /** Starts a sign-in: the short address the runner opens on this computer, which leads to COROS's page. Its answer is taken as it comes. */
  async signIn(): Promise<string> {
    if (await this.connection()) throw new ToolError('COROS is connected already: disconnect_coros first, to sign in anew or with another account.');
    if (this.waiting) return this.waiting.address;
    this.failed = null;
    const server = http.createServer();
    const listen = (port: number) => new Promise<void>((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.off('error', no); ok(); }); });
    await listen(PORT).catch((e: NodeJS.ErrnoException) => { if (e.code === 'EADDRINUSE') return listen(0); throw e; });
    const address = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
    const end = () => { clearTimeout(timeout); server.close(); this.waiting = null; };
    const timeout = setTimeout(() => { this.failed = 'it was not finished within ten minutes'; end(); }, SIGN_IN_TIMEOUT);
    // Neither keeps the server alive once its agent is gone.
    timeout.unref();
    server.unref();
    this.waiting = { address, server };
    try {
      const coros = await discoverCoros(this.fetchFn);
      const redirectUri = `${address}callback`;
      const key = `${coros.issuer} ${redirectUri}`;
      let clientId = (await this.read()).clients[key];
      if (!clientId) {
        clientId = await registerClient(coros, redirectUri, this.fetchFn);
        await this.keep((k) => { k.clients[key] = clientId!; });
      }
      const { verifier, challenge } = await pkcePair();
      const state = randomToken();
      const to = authorizeUrl(coros, clientId, redirectUri, challenge, state);
      server.on('request', (req, res) => {
        const say = (status: number, title: string, text: string) => res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', Connection: 'close' }).end(page(title, text));
        const url = new URL(req.url ?? '/', address);
        if (url.pathname === '/') return void res.writeHead(302, { Location: to, 'Cache-Control': 'no-store', Connection: 'close' }).end();
        // Only the answer to this sign-in: any page could call this address.
        if (url.pathname !== '/callback' || url.searchParams.get('state') !== state) return void say(404, 'Nothing here', 'This is not the answer to the sign-in IsoStride waits for.');
        const code = url.searchParams.get('code');
        const failed = (why: string) => { this.failed = why; say(400, 'COROS was not connected', `${why} Ask your agent to connect COROS again.`); };
        end();
        if (!code) return void failed(`COROS said: ${url.searchParams.get('error_description') ?? url.searchParams.get('error') ?? 'no reason given'}.`);
        exchangeCode(coros, clientId!, redirectUri, code, verifier, this.fetchFn)
          .then((tokens) => this.keep((k) => { k.accounts[this.root] = { server: coros, clientId: clientId!, redirectUri, tokens, connectedAt: new Date().toISOString() }; }))
          .then(() => say(200, 'COROS is connected', 'You can close this page and go back to your agent.'), (e) => failed(corosFailure(e)));
      });
    } catch (e) {
      end();
      throw e instanceof CorosError ? new ToolError(corosFailure(e)) : e;
    }
    return address;
  }

  /** Lets go of the account: COROS is told, and what was kept here removed. */
  async signOut(): Promise<boolean> {
    const conn = await this.connection();
    if (!conn) return false;
    await revokeTokens(conn, this.fetchFn);
    await this.keep((k) => { delete k.accounts[this.root]; });
    return true;
  }

  private timed: typeof fetch = (url, init) => this.fetchFn(url, { ...init, signal: AbortSignal.timeout(CALL_TIMEOUT) });

  /** Runs a task with COROS's tools. A failure of COROS is told in words. */
  async with<T>(task: (call: CallTool) => Promise<T>): Promise<T> {
    let conn = await this.connection();
    if (!conn) throw new ToolError(NOT_CONNECTED);
    const open = (c: CorosConnection) => new CorosMcp(c, async (renewed) => { conn = renewed; await this.keep((k) => { k.accounts[this.root] = renewed; }); }, this.timed, APP_VERSION);
    let coros = open(conn);
    const call: CallTool = async (name, args) => {
      try {
        return await coros.call(name, args);
      } catch (e) {
        if (!(e instanceof CorosError && e.kind === 'auth')) throw e;
        // Each agent starts a server of its own: another may have renewed the sign-in meanwhile, and COROS takes a renewal once.
        const old = conn!.tokens.access;
        let now = await this.connection();
        for (let looks = 0; looks < RENEWAL_LOOKS && now?.tokens.access === old; looks++) { await new Promise((r) => setTimeout(r, RENEWAL_LOOK)); now = await this.connection(); }
        if (!now || now.tokens.access === old) {
          await this.keep((k) => { if (k.accounts[this.root]?.tokens.access === old) delete k.accounts[this.root]; });
          throw e;
        }
        conn = now;
        coros = open(now);
        return coros.call(name, args);
      }
    };
    try {
      return await task(call);
    } catch (e) {
      throw e instanceof CorosError ? new ToolError(corosFailure(e)) : e;
    }
  }

  /** The bytes of a FIT file of COROS, from COROS's own servers only, as the app's page is bound to. */
  download = async (url: string): Promise<Uint8Array> => {
    const { protocol, hostname } = new URL(url);
    if (protocol !== 'https:' || !hostname.endsWith('.coros.com')) throw new ToolError(`Not a file of COROS: ${hostname}`);
    const res = await this.timed(url);
    if (!res.ok) throw new ToolError(`COROS gave HTTP ${res.status} for a FIT file.`);
    return new Uint8Array(await res.arrayBuffer());
  };
}

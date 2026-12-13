import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeJson, PATHS } from '@isostride/core/fs';
import { EMPTY_PLAN, dayAfter, fromCourse, readPlan, todayDay, writePlan } from '@isostride/core/plan';
import { CorosAccount, remembered } from '../../../mcp/src/coros';
import { DiskFolder } from '../../../mcp/src/diskFolder';
import { createServer } from '../../../mcp/src/server';
import { FILES, TEST_DATA } from '../support/fixtures';
import { RECORDS, linkText } from '../support/coros';
import { EASY_COURSE, THRESHOLD_COURSE } from '../support/corosPlan';

/**
 * COROS through the MCP server (requirement "COROS in the MCP server"): COROS's own sign-in finished on this computer,
 * its tokens kept outside the data folder and answered by no tool, the runs fetched and imported, the plan both ways.
 * COROS is played by a fetch that answers as it does: its metadata, its tokens, its MCP tools, its FIT files.
 */
const today = todayDay();
const soon = dayAfter(today, 2);
const later = dayAfter(today, 3);
const compact = (d: string) => d.replace(/-/g, '');
const ORIGIN = 'https://mcpeu.coros.com';

/** The calendar of COROS with one workout two days ahead, and its steps. */
const scheduleText = () => JSON.stringify(`Training Schedule\n====\n\n${soon}\nThreshold 3×10 min\nStandalone workout (scheduled from the workout library)\nidInPlan: 28\nDistance: 11.76 km\nEstimated Time: 55:50\nLoad: 137 TL\n`);
const detailsText = (course: object) => JSON.stringify(`Scheduled Workout Detail\n====\nDate: ${soon}\nidInPlan: 28\nCourse JSON: ${JSON.stringify(course)}\n`);

class FakeCoros {
  calls: { name: string; args: any }[] = [];
  registered: string[] = [];
  revoked = 0;
  /** the access and the renewal COROS takes now; each renewal makes the one before void */
  n = 1;
  course: object = THRESHOLD_COURSE;
  answers: Record<string, (args: any) => string> = {
    querySportRecords: () => RECORDS,
    queryActivityFitFileDownloadUrls: (a) => linkText(a.labelId.endsWith('3') ? 'r3_aa.fit' : 'r2_bb.fit'),
    queryTrainingSchedule: (a) => (a.startDate <= compact(soon) && a.endDate >= compact(soon) ? scheduleText() : '"Training Schedule"'),
    queryScheduledWorkoutDetails: () => detailsText(this.course),
    createScheduledWorkout: () => 'Created. idInPlan: 60',
    createSingleWorkout: () => 'Saved. Workout ID: 77',
    createTrainingPlan: () => 'Saved. Plan ID: 88',
  };

  fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.includes('oauth-protected-resource')) return json({ resource: `${ORIGIN}/mcp`, authorization_servers: [ORIGIN] });
    if (url.includes('oauth-authorization-server')) return json({ issuer: ORIGIN, authorization_endpoint: `${ORIGIN}/authorize`, token_endpoint: `${ORIGIN}/token`, registration_endpoint: `${ORIGIN}/register`, revocation_endpoint: `${ORIGIN}/revoke` });
    if (url === `${ORIGIN}/register`) { this.registered.push(JSON.parse(String(init!.body)).redirect_uris[0]); return json({ client_id: 'client-1' }); }
    if (url === `${ORIGIN}/revoke`) { this.revoked++; return json({}); }
    if (url === `${ORIGIN}/token`) {
      const form = new URLSearchParams(String(init!.body));
      if (form.get('grant_type') === 'refresh_token' && form.get('refresh_token') !== `renewal-${this.n}`) return json({ error: 'invalid_grant' }, 400);
      if (form.get('grant_type') === 'refresh_token') this.n++;
      return json({ access_token: `access-${this.n}`, refresh_token: `renewal-${this.n}`, expires_in: 3600 });
    }
    if (url.endsWith('.fit')) return new Response(new Uint8Array(fs.readFileSync(path.join(TEST_DATA, url.endsWith('r3_aa.fit') ? FILES.pace4 : FILES.later))));
    if ((init!.headers as any).Authorization !== `Bearer access-${this.n}`) return json({}, 401);
    const m = JSON.parse(String(init!.body));
    if (m.id === undefined) return new Response(null, { status: 202 });
    if (m.method === 'initialize') return json({ jsonrpc: '2.0', id: m.id, result: {} });
    this.calls.push({ name: m.params.name, args: m.params.arguments });
    return json({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: this.answers[m.params.name]?.(m.params.arguments) ?? '' }] } });
  }) as typeof fetch;
}

let dir: string;
let home: string;
let folder: DiskFolder;
let coros: FakeCoros;
let clients: Client[];
async function agent(account: CorosAccount | null = new CorosAccount(home, folder.root, coros.fetch)) {
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([createServer(folder, account).connect(b), client.connect(a)]);
  clients.push(client);
  const ask = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args }) as { content: { text: string }[]; isError?: boolean };
    return { said: r.content[0].text, error: !!r.isError };
  };
  return {
    ask,
    call: async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
      const { said, error } = await ask(name, args);
      if (error) throw new Error(`${name}: ${said}`);
      try { return JSON.parse(said); } catch { return said; }
    },
  };
}
type Agent = Awaited<ReturnType<typeof agent>>;
/** The sign-in as the runner's browser goes through it: the short address, COROS's page, and back with a code. */
async function signIn(a: Agent): Promise<{ status: number; text: string }> {
  const { open } = await a.call('connect_coros');
  const there = new URL((await fetch(open, { redirect: 'manual' })).headers.get('location')!);
  expect(there.origin).toBe(ORIGIN);
  const back = new URL(there.searchParams.get('redirect_uri')!);
  back.search = new URLSearchParams({ code: 'code-1', state: there.searchParams.get('state')! }).toString();
  const r = await fetch(back);
  return { status: r.status, text: await r.text() };
}
const keptFile = () => path.join(home, 'coros.json');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'isostride-mcp-coros-'));
  home = path.join(dir, 'config');
  folder = new DiskFolder(path.join(dir, 'data'));
  fs.mkdirSync(folder.root);
  coros = new FakeCoros();
  clients = [];
});
afterEach(async () => { await Promise.all(clients.map((c) => c.close())); fs.rmSync(dir, { recursive: true, force: true }); });

describe('The COROS account of the MCP server', () => {
  it('Signed in on COROS’s page, its tokens kept outside the data folder and shown by no tool', async () => {
    const a = await agent();
    expect((await a.call('get_coros')).connected_since).toBeUndefined();
    expect(await a.ask('fetch_coros_runs')).toMatchObject({ error: true, said: expect.stringContaining('connect_coros') });
    const waiting = await a.call('connect_coros');
    // Asked again, the same sign-in; another's answer to it is not taken.
    expect((await a.call('connect_coros')).open).toBe(waiting.open);
    expect((await a.call('get_coros')).sign_in_waits_at).toBe(waiting.open);
    expect((await fetch(`${waiting.open}callback?code=evil&state=guess`)).status).toBe(404);
    expect((await a.call('get_coros')).connected_since).toBeUndefined();
    expect(await signIn(a)).toMatchObject({ status: 200, text: expect.stringContaining('COROS is connected') });
    const state = await a.ask('get_coros');
    expect(JSON.parse(state.said).connected_since).toMatch(/^\d{4}-/);
    expect(state.said).not.toContain('access-');
    expect(fs.readFileSync(keptFile(), 'utf8')).toContain('renewal-1');
    if (process.platform !== 'win32') expect(fs.statSync(keptFile()).mode & 0o777).toBe(0o600);
    const inside = fs.readdirSync(folder.root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => fs.readFileSync(path.join(e.parentPath, e.name), 'utf8'));
    expect(inside.join()).not.toContain('renewal-');
    expect(await a.ask('connect_coros')).toMatchObject({ error: true, said: expect.stringContaining('connected already') });
    // Let go: COROS told, nothing kept; a new sign-in registers no second time.
    expect(await a.call('disconnect_coros')).toContain('disconnected');
    expect(coros.revoked).toBe(1);
    expect(fs.readFileSync(keptFile(), 'utf8')).not.toContain('renewal-');
    expect(await a.call('disconnect_coros')).toContain('not connected');
    await signIn(a);
    expect(coros.registered).toHaveLength(1);
  });

  it('A sign-in the runner refuses, the demo, and a place inside the data folder', async () => {
    const a = await agent();
    const { open } = await a.call('connect_coros');
    const state = new URL((await fetch(open, { redirect: 'manual' })).headers.get('location')!).searchParams.get('state')!;
    const r = await fetch(`${open}callback?${new URLSearchParams({ state, error: 'access_denied', error_description: '<b>no</b>' })}`);
    expect(r.status).toBe(400);
    expect(await r.text()).not.toContain('<b>');
    expect((await a.call('get_coros')).last_sign_in_failed).toContain('no');
    expect(await (await agent(null)).ask('connect_coros')).toMatchObject({ error: true, said: expect.stringContaining('demo') });
    expect(() => new CorosAccount(path.join(folder.root, 'x'), folder.root)).toThrow('never kept in the data folder');
  });

  it('A sign-in renewed by another agent’s server is taken up; one COROS no longer takes is let go', async () => {
    const [a, b] = [await agent(), await agent()];
    await signIn(a);
    await writePlan(folder, EMPTY_PLAN);
    // The access has ended: the first to call renews it, the second reads what the first kept.
    const kept = JSON.parse(fs.readFileSync(keptFile(), 'utf8'));
    kept.accounts[folder.root].tokens.access = 'ended';
    fs.writeFileSync(keptFile(), JSON.stringify(kept));
    await Promise.all([a.call('import_coros_plan'), b.call('import_coros_plan')]);
    expect(coros.n).toBe(2);
    expect(fs.readFileSync(keptFile(), 'utf8')).toContain('renewal-2');
    coros.n = 9;
    expect(await a.ask('import_coros_plan')).toMatchObject({ error: true, said: expect.stringContaining('connect again') });
    expect((await a.call('get_coros')).connected_since).toBeUndefined();
  });
});

describe('Runs and the plan through the MCP server', () => {
  it('The runs COROS has and the folder has not, fetched and imported once', async () => {
    const a = await agent();
    await signIn(a);
    expect(await a.call('fetch_coros_runs')).toMatchObject({ fetched: 2, imported: 2 });
    expect((await a.call('search_runs', {})).total ?? 2).toBe(2);
    const again = await a.call('fetch_coros_runs');
    expect(again.fetched).toBe(0);
    expect((await a.call('get_coros')).runs_fetched_up_to).toBe(today);
    await expect(new CorosAccount(home, folder.root, coros.fetch).download('https://example.com/a.fit')).rejects.toThrow('Not a file of COROS');
  });

  it('The plan of COROS brought in, what changed on both sides asked about, and undone', async () => {
    const a = await agent();
    await signIn(a);
    expect((await a.call('import_coros_plan')).done).toContain('1 on the calendar');
    const [p] = (await readPlan(folder)).schedule;
    expect(p).toMatchObject({ day: soon, workout: { name: 'Threshold 3×10 min' } });
    // Changed here and there.
    await a.call('change_scheduled', { id: p.id, workout: { name: 'Mine' } });
    coros.course = { ...THRESHOLD_COURSE, courseName: 'Theirs' };
    const both = await a.call('import_coros_plan');
    expect(both.result).toMatchObject({ changed_on_both: [{ id: p.id, name: 'Mine', day: soon }] });
    expect(await a.ask('import_coros_plan', { take_coros_version: ['nope'] })).toMatchObject({ error: true, said: expect.stringContaining('nope') });
    await a.call('import_coros_plan', { take_coros_version: [p.id] });
    expect((await readPlan(folder)).schedule[0].workout.name).toBe('Theirs');
    await a.call('undo');
    expect((await readPlan(folder)).schedule[0].workout.name).toBe('Mine');
  });

  it('What waits sent to COROS once, the plan changed in the app meanwhile kept', async () => {
    const a = await agent();
    await signIn(a);
    const easy = fromCourse(EASY_COURSE, 'e');
    const other = { ...easy, id: 'o', name: 'Other' };
    const weeks = { id: 'plan-1', name: 'Four weeks', overview: '', weeks: 4, phases: [], days: Array.from({ length: 28 }, (_, d) => ({ day: d, workouts: [easy] })) };
    const plan = { ...EMPTY_PLAN, schedule: [{ id: 'p1', day: soon, workout: easy }, { id: 'p2', day: later, workout: other }], library: [easy], plans: [weeks, { ...weeks, id: 'short', weeks: 2 }] };
    await writePlan(folder, plan);
    expect((await a.call('get_coros')).planned_to_send).toEqual([{ id: 'p1', day: soon, name: 'Easy 6 km', state: 'Not on COROS' }, { id: 'p2', day: later, name: 'Other', state: 'Not on COROS' }]);
    expect(await a.ask('send_to_coros')).toMatchObject({ error: true });
    expect(await a.ask('send_to_coros', { planned: ['nope'] })).toMatchObject({ error: true, said: expect.stringContaining('Nothing was sent') });
    // While COROS answers, the runner renames the other one in the app.
    coros.answers.createScheduledWorkout = () => {
      fs.writeFileSync(path.join(folder.root, PATHS.plan), fs.readFileSync(path.join(folder.root, PATHS.plan), 'utf8').replace('"Other"', '"Renamed"'));
      return 'Created. idInPlan: 60';
    };
    expect(await a.call('send_to_coros', { planned: ['p1'] })).toBe('Sent 1 to COROS.');
    const after = await readPlan(folder);
    expect(after.schedule.map((p) => [p.workout.name, p.workout.coros?.idInPlan])).toEqual([['Easy 6 km', '60'], ['Renamed', undefined]]);
    expect((await a.call('get_coros')).planned_to_send).toHaveLength(1);
    // Moved here, it waits again: COROS has it on the day before.
    await a.call('change_scheduled', { id: 'p1', move_to: dayAfter(today, 5) });
    expect((await a.call('get_coros')).planned_to_send).toContainEqual(expect.objectContaining({ id: 'p1', moved_from: soon }));
    expect(await a.call('send_to_coros', { workouts: 'all', training_plan: { id: 'plan-1', start: today } })).toContain('Sent 1 to COROS.');
    expect(coros.calls.map((c) => c.name)).toEqual(expect.arrayContaining(['createSingleWorkout', 'createTrainingPlan']));
    expect((await readPlan(folder)).plans[0].coros).toMatchObject({ planId: '88' });
    expect(await a.call('send_to_coros', { training_plan: { id: 'short', start: today } })).toContain('4 to 16 weeks');
    expect(await a.call('send_to_coros', { workouts: 'all' })).toContain('Nothing waits');
  });

  it('A question asked twice goes to COROS once', async () => {
    let n = 0;
    const call = remembered(async () => ({ text: String(++n), isError: false }));
    expect([await call('a', { x: 1 }), await call('a', { x: 1 }), await call('a', { x: 2 })].map((r) => r.text)).toEqual(['1', '1', '2']);
    await writeJson(folder, PATHS.coros, { fetched: {} });
  });
});

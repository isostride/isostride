import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const REPO = path.resolve(__dirname, '../../../..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeql-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

const rule = (id: string, severity?: string) => ({ id, properties: severity ? { 'security-severity': severity } : {} });
const finding = (ruleId: string, uri: string, text: string) => ({ ruleId, message: { text }, locations: [{ physicalLocation: { artifactLocation: { uri }, region: { startLine: 7 } } }] });
const sarif = (language: string, read: string[], results: unknown[] = []) => ({
  version: '2.1.0',
  runs: [{
    automationDetails: { id: `/language:${language}/` }, artifacts: read.map((uri) => ({ location: { uri } })), results,
    tool: { driver: { name: 'CodeQL', rules: [] }, extensions: [{ rules: [rule('js/regex-injection', '7.5'), rule('js/unused-local-variable')] }] },
  }],
});

/** A repository of two code files, a text and the sensors as they are, its analysis as given. */
function repository(name: string, reports: Record<string, unknown>): string {
  const root = path.join(dir, name);
  const write = (f: string, text: string) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); };
  for (const f of ['.radical/sensors/codeql.mjs', '.radical/sensors/sensors.json', '.github/codeql/config.yml']) write(f, fs.readFileSync(path.join(REPO, f), 'utf8'));
  for (const f of ['a.ts', 'b c.tsx', 'notes.md']) write(f, '');
  spawnSync('git', ['init', '-q'], { cwd: root });
  spawnSync('git', ['add', 'a.ts', 'b c.tsx', 'notes.md'], { cwd: root });
  for (const [f, report] of Object.entries(reports)) write(`apps/app/reports/codeql/${f}`, JSON.stringify(report));
  return root;
}

/** A sensor run as radical sense run runs it: its exit code, what it said and what it measured. */
function sense(root: string, what: string, ci = '') {
  const metricsOut = path.join(root, `${what}.json`);
  const { command } = (JSON.parse(fs.readFileSync(path.join(root, '.radical/sensors/sensors.json'), 'utf8')) as { sensors: Record<string, { command: string }> }).sensors[`codeql-${what}`];
  const [node, ...args] = command.split(' ');
  const r = spawnSync(node, [...args, '--context', JSON.stringify({ metricsOut })], { cwd: root, encoding: 'utf8', env: { ...process.env, CI: ci } });
  const measured = fs.existsSync(metricsOut) ? (JSON.parse(fs.readFileSync(metricsOut, 'utf8')) as { measurements: { metric: string; value: number }[] }).measurements : null;
  return { code: r.status, said: r.stdout + r.stderr, values: measured && Object.fromEntries(measured.map((m) => [m.metric, m.value])) };
}

describe('Static analysis', () => {
  it('Security, quality and the code not read are measured apart', () => {
    const root = repository('found', {
      'js.sarif': sarif('javascript-typescript', ['a.ts'], [finding('js/regex-injection', 'a.ts', 'Built from input.'), finding('js/unused-local-variable', 'a.ts', 'Unused variable x.')]),
      // The analysis of the workflows lists a code file too, and checks none.
      'actions.sarif': sarif('actions', ['b c.tsx']),
    });
    const security = sense(root, 'security');
    expect(security).toMatchObject({ code: 0, values: { 'codeql.security.findings': 1 } });
    expect(security.said).toContain('a.ts:7 js/regex-injection (severity 7.5): Built from input.');
    expect(security.said).not.toContain('unused');
    const quality = sense(root, 'quality');
    expect(quality).toMatchObject({ code: 0, values: { 'codeql.quality.findings': 1 } });
    expect(quality.said).toContain('a.ts:7 js/unused-local-variable: Unused variable x.');
    const scope = sense(root, 'scope');
    expect(scope).toMatchObject({ code: 0, values: { 'codeql.languages': 2, 'codeql.files.missed': 1, 'codeql.rules.excluded': 1 } });
    expect(scope.said).toContain('b c.tsx');
    // The pipeline's log is public: a security finding's place stays out of it.
    const inPublic = sense(root, 'security', 'true');
    expect(inPublic.values).toEqual({ 'codeql.security.findings': 1 });
    expect(inPublic.said).not.toContain('a.ts');
  });

  it('An analysis that did not run measures nothing', () => {
    const root = repository('none', {});
    for (const what of ['security', 'quality', 'scope']) expect(sense(root, what)).toMatchObject({ code: 2, values: null });
  });

  it('A finding, or no analysis, fails the verdict of a change', () => {
    // The verdict as the pipeline takes it: radical sense run measures what the model's fitness functions
    // name, radical check judges it; kept nowhere, on a copy of the model without what was measured before.
    const verdict = (name: string, reports: Record<string, unknown>) => {
      const root = repository(name, reports);
      const model = path.join(root, '.radical/model');
      const metrics = path.join(root, 'metrics');
      fs.cpSync(path.join(REPO, '.radical/model'), model, { recursive: true, filter: (f) => !f.endsWith('.state') });
      const radical = (...args: string[]) => spawnSync('sh', [path.join(REPO, 'radical.sh'), ...args], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
      expect(radical('sense', 'run', '--trigger', 'pull-request', '--folder', model, '--out', metrics).status).toBe(0);
      const { findings } = JSON.parse(radical('check', model, '--metrics', metrics, '--format', 'json', '--no-keep').stdout) as { findings: { rule: string; severity: string; message: string }[] };
      return findings.filter((f) => f.message.includes('codeql.')).map((f) => `${f.severity} ${f.rule} ${/"([^"]+)"/.exec(f.message)?.[1]}`).sort();
    };
    const read = ['a.ts', 'b c.tsx'];
    expect(verdict('clean', { 'js.sarif': sarif('javascript-typescript', read), 'actions.sarif': sarif('actions', []) })).toEqual([]);
    expect(verdict('flaw', { 'js.sarif': sarif('javascript-typescript', read, [finding('js/regex-injection', 'a.ts', 'Built from input.')]), 'actions.sarif': sarif('actions', []) })).toEqual(['error metric-failed No CodeQL security findings']);
    const none = verdict('nothing', {});
    expect(new Set(none)).toEqual(new Set(['All the code analysed', 'No CodeQL quality findings', 'No CodeQL security findings'].map((n) => `error metric-not-measured ${n}`)));
  });

  it('CI/CD analyses every push and pull request and waits for what was found', () => {
    const deploy = fs.readFileSync(path.join(REPO, '.github/workflows/deploy.yml'), 'utf8');
    const codeql = fs.readFileSync(path.join(REPO, '.github/workflows/codeql.yml'), 'utf8');
    const called = deploy.slice(deploy.indexOf('\n  codeql:\n'), deploy.indexOf('\n  check:\n'));
    expect(called).toContain('uses: ./.github/workflows/codeql.yml');
    expect(called).not.toMatch(/^ {4}(if|needs):/m);
    expect(deploy).toContain('needs: [known, tests, shuffled, e2e, e2e-webkit, static, codeql]');
    expect(deploy).toContain('cp -R ci/codeql/. reports/codeql/');
    expect(codeql).toMatch(/workflow_call:/);
    expect(codeql).toMatch(/schedule:\n\s+- cron:/);
    expect(codeql).toContain('language: [javascript-typescript, actions]');
    expect(codeql).toContain('config-file: ./.github/codeql/config.yml');
    expect(fs.readFileSync(path.join(REPO, '.github/codeql/config.yml'), 'utf8')).toMatch(/- uses: security-and-quality[\s\S]*\npaths:\n {2}- '\.'\n {2}- \.radical\/sensors\n/);
  });
});

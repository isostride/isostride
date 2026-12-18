#!/usr/bin/env node
// The CodeQL sensors of sensors.json, for the fitness functions of the ADR "Static analysis with
// CodeQL". They read what CodeQL found (its SARIF files, one per language, in apps/app/reports/codeql:
// the pipeline's, .github/workflows/codeql.yml, or those of npm run codeql) and measure
//   security  codeql.security.findings   findings of the rules with a security severity
//   quality   codeql.quality.findings    the other findings
//   scope     codeql.languages           languages analysed
//             codeql.files.missed        JavaScript and TypeScript files in git that no analysis read
//             codeql.rules.excluded      rules the configuration leaves out
// as radical-metrics/1 into the context's metricsOut. A sensor only measures: the model's conditions
// judge. Without the analysis it measures nothing and exits 2, and radical check then says so.
//   by hand: node .radical/sensors/codeql.mjs <security|quality|scope>
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '../..');
const REPORTS = 'apps/app/reports/codeql';
const CONFIG = '.github/codeql/config.yml';
const CODE = /\.[cm]?[jt]sx?$/;

/** The runs of the SARIF files of a folder. */
export function runsOf(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.sarif')).sort().flatMap((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')).runs);
}

/** What CodeQL found: each finding with its rule, its place and its security severity (null: none, a matter of quality). */
export function findingsOf(runs) {
  return runs.flatMap((run) => {
    const rules = new Map([run.tool.driver, ...(run.tool.extensions ?? [])].flatMap((d) => d.rules ?? []).map((r) => [r.id, r]));
    return run.results.map((r) => {
      const at = r.locations?.[0]?.physicalLocation;
      const severity = rules.get(r.ruleId)?.properties?.['security-severity'];
      return { rule: r.ruleId, at: `${at?.artifactLocation?.uri ?? '?'}:${at?.region?.startLine ?? 1}`, text: r.message.text.split('\n')[0], severity: severity === undefined ? null : Number(severity) };
    });
  });
}

/** The languages of the runs, by the category each was analysed under (/language:<name>). */
export const languagesOf = (runs) => [...new Set(runs.map((r) => /\/language:([\w-]+)/.exec(r.automationDetails?.id ?? '')?.[1]).filter(Boolean))].sort();

/** The code files the analysis of JavaScript and TypeScript did not read (that of the workflows lists some too, and checks none). */
export function missedBy(runs, files) {
  const read = new Set(runs.filter((r) => languagesOf([r])[0]?.startsWith('javascript')).flatMap((r) => (r.artifacts ?? []).map((a) => decodeURIComponent(a.location?.uri ?? ''))));
  return files.filter((f) => CODE.test(f) && !read.has(f));
}

/** The rules the configuration leaves out (query-filters, exclude: id). */
export const excludedRules = (config) => [...config.matchAll(/^\s*- exclude:\s*\n\s+id:\s*(\S+)/gm)].map((m) => m[1]);

/** What a sensor measures, and the lines that say it. */
export function measure(what, { runs, files, config }) {
  if (what === 'scope') {
    const languages = languagesOf(runs), missed = missedBy(runs, files), excluded = excludedRules(config);
    return {
      measurements: [{ metric: 'codeql.languages', value: languages.length }, { metric: 'codeql.files.missed', value: missed.length }, { metric: 'codeql.rules.excluded', value: excluded.length }],
      summary: `CodeQL analysed ${languages.join(', ') || 'no language'}; ${missed.length} code files missed; rules left out: ${excluded.join(', ') || 'none'}.`,
      details: missed,
    };
  }
  const found = findingsOf(runs).filter((f) => (f.severity !== null) === (what === 'security'));
  return {
    measurements: [{ metric: `codeql.${what}.findings`, value: found.length }],
    summary: `CodeQL, ${what}: ${found.length} findings.`,
    details: found.map((f) => `${f.at} ${f.rule}${f.severity === null ? '' : ` (severity ${f.severity})`}: ${f.text}`),
  };
}

function main([what, ...args]) {
  if (!['security', 'quality', 'scope'].includes(what)) { console.error('codeql.mjs <security|quality|scope>'); process.exit(2); }
  const at = args.indexOf('--context');
  const out = at < 0 ? null : JSON.parse(args[at + 1]).metricsOut;
  const runs = runsOf(join(ROOT, REPORTS));
  if (!runs.length) { console.error(`No analysis in ${REPORTS}: the pipeline makes it, or npm run codeql where the CodeQL CLI is installed.`); process.exit(2); }
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter((f) => f && existsSync(join(ROOT, f)));
  const found = measure(what, { runs, files, config: readFileSync(join(ROOT, CONFIG), 'utf8') });
  if (out) writeFileSync(out, JSON.stringify({ format: 'radical-metrics', version: 1, source: `codeql-${what}`, at: new Date().toISOString(), measurements: found.measurements }, null, 1));
  console.log(found.summary);
  // The pipeline's log is public: a security finding is told there by its number only, its place in the repository's Security tab.
  if (process.env.CI && what === 'security') { if (found.details.length) console.log('Where: Security › Code scanning of the repository.'); } else for (const d of found.details) console.log(`  ${d}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));

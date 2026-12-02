#!/usr/bin/env node
// The site's analytics from CloudFront's access logs (infra/analytics.tf): no script or cookie on the site,
// no IP address in the logs. Syncs the logs bucket to infra/.analytics and prints the page views of the last
// days by day, page, referrer, country, device and browser; and the openings of the app (its logs beside the site's), above all
// those from the site, by the site's page they came from.
//
//   npm run analytics                       the last 30 days
//   npm run analytics -- --days 90 --profile isostride
//
// A page view is an HTML answer of 200 or 304 to a GET of a person (bots told apart by their user agent); an
// entry is a page view whose referrer is not the site itself (another site, a search engine, or none).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BOT = /bot|crawl|spider|slurp|scrape|preview|monitor|uptime|lighthouse|headless|phantom|curl|wget|python|go-http|java\/|okhttp|axios|node-fetch|libwww|httpclient|facebookexternalhit|embedly|whatsapp|telegram|discord|semrush|ahrefs|mj12|dotbot|petal|bytespider|gptbot|claude|perplexity/i;
const SITE_HOSTS = ['isostride.com', 'www.isostride.com'];
const APP_HOSTS = ['app.isostride.com'];

/** A field of a log record as it was written: CloudFront URL-encodes some and writes "-" for none. */
const field = (r, name) => {
  const v = r[name];
  if (v == null || v === '-' || v === '') return '';
  const s = String(v);
  try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; }
};

const dayOf = (timestamp) => {
  const t = Number(timestamp);
  if (!Number.isFinite(t)) return '';
  return new Date(t > 1e12 ? t : t * 1000).toISOString().slice(0, 10);
};

/** /pl.html, /pl/, /index.html → /pl, /pl, / */
const pageOf = (uri) => {
  let p = uri.replace(/\.html$/, '').replace(/\/index$/, '/');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return p || '/';
};

const looksLikePage = (uri) => !uri.startsWith('/_next/') && (uri.endsWith('.html') || !uri.slice(uri.lastIndexOf('/') + 1).includes('.'));

export const isBot = (ua) => !ua || BOT.test(ua);

export const deviceOf = (ua) => (/iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|iPhone|Android/i.test(ua) ? 'mobile' : 'desktop');

export const browserOf = (ua) =>
  /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox'
    : /Chrome|CriOS|Chromium/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'other';

/** Whether the record is a person's view of a page (not a file, an error, a redirect or a bot). */
export const isPageView = (r) => {
  if (field(r, 'cs-method') !== 'GET') return false;
  const status = Number(r['sc-status']);
  if (status !== 200 && status !== 304) return false;
  const type = field(r, 'sc-content-type');
  const uri = field(r, 'cs-uri-stem');
  if (type ? !type.startsWith('text/html') : !looksLikePage(uri)) return false;
  return !isBot(field(r, 'cs(User-Agent)'));
};

const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const ranked = (map) => [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0])));

/**
 * The page views of the days from..to (yyyy-mm-dd, both in) of the given log records.
 * @param {Record<string, unknown>[]} records
 * @param {{ from: string, to: string, siteHosts?: string[] }} range
 */
export function summarize(records, { from, to, siteHosts = SITE_HOSTS }) {
  const days = new Map();
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    days.set(d.toISOString().slice(0, 10), { views: 0, entries: 0 });
  }
  const pages = new Map(), referrers = new Map(), countries = new Map(), devices = new Map(), browsers = new Map();
  let views = 0, entries = 0, bots = 0;
  for (const r of records) {
    const day = dayOf(r.timestamp);
    if (!days.has(day)) continue;
    if (!isPageView(r)) {
      if (field(r, 'cs-method') === 'GET' && isBot(field(r, 'cs(User-Agent)'))) bots++;
      continue;
    }
    views++;
    days.get(day).views++;
    count(pages, pageOf(field(r, 'cs-uri-stem')));
    const ua = field(r, 'cs(User-Agent)');
    count(devices, deviceOf(ua));
    count(browsers, browserOf(ua));
    count(countries, field(r, 'c-country') || '?');
    let host = '';
    try { host = new URL(field(r, 'cs(Referer)')).hostname; } catch { /* none */ }
    if (siteHosts.includes(host)) continue;
    entries++;
    days.get(day).entries++;
    count(referrers, host.replace(/^www\./, '') || '(direct)');
  }
  return {
    views, entries, bots,
    days: [...days].map(([date, d]) => ({ date, ...d })),
    pages: ranked(pages), referrers: ranked(referrers), countries: ranked(countries),
    devices: ranked(devices), browsers: ranked(browsers),
  };
}

/**
 * The openings of the app over the days from..to of the given log records (the runner's "liczyc kto kliknal app.isostride.com"):
 * a page of the app loaded by a person (the app moves between its screens without loading another, so a load is an opening, or a
 * reload); those whose referrer is the site counted by the site's page, the others by where they came from. The link's query
 * (the demo's ?demo) is not logged, so the demo is not told from the app.
 * @param {Record<string, unknown>[]} records
 * @param {{ from: string, to: string, siteHosts?: string[], appHosts?: string[] }} range
 */
export function summarizeApp(records, { from, to, siteHosts = SITE_HOSTS, appHosts = APP_HOSTS }) {
  const days = new Map();
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    days.set(d.toISOString().slice(0, 10), { opens: 0, fromSite: 0 });
  }
  const sitePages = new Map(), referrers = new Map();
  let opens = 0, fromSite = 0;
  for (const r of records) {
    const day = dayOf(r.timestamp);
    if (!days.has(day) || !isPageView(r)) continue;
    opens++;
    days.get(day).opens++;
    let ref = null;
    try { ref = new URL(field(r, 'cs(Referer)')); } catch { /* none */ }
    if (ref && siteHosts.includes(ref.hostname)) {
      fromSite++;
      days.get(day).fromSite++;
      count(sitePages, pageOf(ref.pathname));
    } else if (!ref || !appHosts.includes(ref.hostname)) count(referrers, ref ? ref.hostname.replace(/^www\./, '') : '(direct)');
  }
  return { opens, fromSite, days: [...days].map(([date, d]) => ({ date, ...d })), sitePages: ranked(sitePages), referrers: ranked(referrers) };
}

/**
 * Every record of the log files under dir, of files from the day before `from` on (by their path, when it says), of one
 * distribution's: those of the site under site/, the app's under app/ (their records name only the distribution's own host).
 */
export function readLogs(dir, from, part = 'site') {
  const records = [];
  const since = new Date(`${from}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - 1);
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      if (!p.split(path.sep).includes(part)) continue;
      const m = p.match(/(\d{4})\/(\d{2})\/(\d{2})\//);
      if (m && new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`) < since) continue;
      const raw = fs.readFileSync(p);
      const text = (p.endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8').trim();
      if (!text) continue;
      if (text.startsWith('[')) { records.push(...JSON.parse(text)); continue; }
      for (const line of text.split('\n')) if (line.trim()) records.push(JSON.parse(line));
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return records;
}

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

function table(title, rows, total, limit = 15) {
  console.log(`\n${title}`);
  if (!rows.length) { console.log('  —'); return; }
  const w = Math.max(...rows.slice(0, limit).map(([k]) => String(k).length));
  for (const [k, n] of rows.slice(0, limit)) {
    console.log(`  ${String(k).padEnd(w)}  ${String(n).padStart(6)}  ${total ? `${Math.round((100 * n) / total)}%`.padStart(4) : ''}`);
  }
  if (rows.length > limit) console.log(`  … ${rows.length - limit} more`);
}

function main() {
  const root = path.dirname(new URL(import.meta.url).pathname);
  const days = Number(arg('days') ?? 30);
  const tfvars = path.join(root, 'terraform.tfvars');
  const profile = arg('profile') ?? process.env.AWS_PROFILE
    ?? (fs.existsSync(tfvars) ? fs.readFileSync(tfvars, 'utf8').match(/^\s*aws_profile\s*=\s*"([^"]+)"/m)?.[1] : undefined);
  const bucket = arg('bucket') ?? process.env.LOGS_BUCKET
    ?? execFileSync('terraform', [`-chdir=${root}`, 'output', '-raw', 'logs_bucket'], { encoding: 'utf8' }).trim();
  const cache = path.join(root, '.analytics');

  const sync = ['s3', 'sync', `s3://${bucket}`, cache, '--only-show-errors', '--region', 'us-east-1'];
  if (profile) sync.push('--profile', profile);
  execFileSync('aws', sync, { stdio: 'inherit' });

  const to = new Date().toISOString().slice(0, 10);
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - days + 1);
  const from = start.toISOString().slice(0, 10);
  const s = summarize(readLogs(cache, from, 'site'), { from, to });

  console.log(`isostride.com, ${from} – ${to} (UTC): ${s.views} page views, ${s.entries} entries; ${s.bots} requests of bots left out`);
  const peak = Math.max(1, ...s.days.map((d) => d.views));
  console.log('\nDay          views  entries');
  for (const d of s.days) {
    console.log(`  ${d.date}  ${String(d.views).padStart(5)}  ${String(d.entries).padStart(7)}  ${'█'.repeat(Math.round((30 * d.views) / peak))}`);
  }
  table('Pages', s.pages, s.views);
  table('Entries from', s.referrers, s.entries);
  table('Countries', s.countries, s.views);
  table('Devices', s.devices, s.views);
  table('Browsers', s.browsers, s.views);

  const a = summarizeApp(readLogs(cache, from, 'app'), { from, to });
  console.log(`\n\napp.isostride.com, ${from} – ${to} (UTC): ${a.opens} openings, ${a.fromSite} of them from the site (its logs since 2 Dec 2026)`);
  console.log('\nDay          opens  from the site');
  for (const d of a.days) if (d.opens) console.log(`  ${d.date}  ${String(d.opens).padStart(5)}  ${String(d.fromSite).padStart(13)}`);
  table('From the site, by its page', a.sitePages, a.fromSite);
  table('From elsewhere', a.referrers, a.opens - a.fromSite);
}

if (import.meta.main) main();

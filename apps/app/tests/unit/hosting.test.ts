import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

/** A CloudFront Function of infra/functions, run as CloudFront runs it: its handler on a viewer request. */
type Request = { uri: string; headers: Record<string, { value: string }>; querystring: Record<string, { value: string; multiValue?: { value: string }[] }> };
const load = (name: string) => new Function(`${fs.readFileSync(path.resolve(__dirname, `../../../../infra/functions/${name}.js`), 'utf8')}; return handler;`)() as (e: { request: Request }) => Request & { statusCode?: number; headers: Record<string, { value: string }> };
const request = (uri: string, host: string, querystring: Request['querystring'] = {}) => ({ request: { uri, headers: { host: { value: host } }, querystring } });

describe('App and site served from AWS', () => {
  it('Paths of the static export served', () => {
    // The app at app.<domain>: its pages as the export lays them out, its files as they are.
    const app = load('app');
    const uri = (u: string) => app(request(u, 'app.isostride.com')).uri;
    expect(['/', '/run', '/run/', '/settings', '/run.txt', '/_next/static/chunks/a.js', '/icon.svg'].map(uri))
      .toEqual(['/index.html', '/run.html', '/run.html', '/settings.html', '/run.txt', '/_next/static/chunks/a.js', '/icon.svg']);
    // The site at <domain>: the same, and www sent to the bare domain with the query kept.
    const site = load('site');
    expect(site(request('/about', 'isostride.com')).uri).toBe('/about.html');
    const moved = site(request('/pricing', 'www.isostride.com', { a: { value: '1' }, b: { value: '', multiValue: [{ value: 'x' }, { value: 'y' }] } }));
    expect(moved.statusCode).toBe(301);
    expect(moved.headers.location.value).toBe('https://isostride.com/pricing?a=1&b=x&b=y');
  });
});

describe('Mail at the domain', () => {
  it("Zoho Mail's records of the domain", () => {
    const infra = (name: string) => fs.readFileSync(path.resolve(__dirname, `../../../../infra/${name}`), 'utf8');
    const mail = JSON.parse(infra('mail.json')) as { address: string; mx: string[]; txt: string[]; dmarc: string; dkim: null | { selector: string; value: string } };
    expect(mail.address).toBe('contact@isostride.com');
    // Mail to the domain goes to Zoho's EU servers, the first one first.
    expect(mail.mx).toEqual(['10 mx.zoho.eu', '20 mx2.zoho.eu', '50 mx3.zoho.eu']);
    // One TXT record set at the domain: Zoho's verification and one SPF, which lets Zoho send as the domain.
    expect(mail.txt.filter((t) => t.startsWith('zoho-verification='))).toHaveLength(1);
    expect(mail.txt.filter((t) => t.startsWith('v=spf1'))).toEqual(['v=spf1 include:zohomail.eu ~all']);
    expect(mail.dmarc).toMatch(/^v=DMARC1; p=(none|quarantine|reject);/);
    if (mail.dkim) expect(mail.dkim.value).toMatch(/^v=DKIM1;/);
    // Terraform makes each record from these values.
    const tf = infra('mail.tf');
    for (const used of ['local.mail.mx', 'local.mail.txt', 'local.mail.dmarc', 'local.mail.dkim']) expect(tf).toContain(used);
  });
});

describe('Site analytics without consent', () => {
  it("Site's visits counted from logs", async () => {
    const infra = (name: string) => path.resolve(__dirname, `../../../../infra/${name}`);
    // The site's distribution logged without anything personal: no address, cookie or query.
    const tf = fs.readFileSync(infra('analytics.tf'), 'utf8');
    const fields = [...tf.match(/site_log_fields = \[([^\]]*)\]/)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(fields).toEqual(expect.arrayContaining(['timestamp', 'cs-uri-stem', 'sc-status', 'sc-content-type', 'cs(Referer)', 'cs(User-Agent)', 'c-country']));
    for (const personal of ['c-ip', 'x-forwarded-for', 'cs(Cookie)', 'cs-uri-query']) expect(fields).not.toContain(personal);
    expect(tf).toContain('resource_arn = module.site.distribution_arn');
    // The app's distribution with the same fields, into app/ ("liczyc kto kliknal app.isostride.com", "tylko czytanie logow").
    expect(tf).toContain('resource_arn = module.app.distribution_arn');
    expect([...tf.matchAll(/record_fields\s*=\s*local\.site_log_fields/g)]).toHaveLength(2);
    // No script on the site reaches anyone else.
    const csp = JSON.parse(fs.readFileSync(infra('csp.json'), 'utf8')) as { site: string };
    expect(csp.site).toMatch(/script-src 'self' 'unsafe-inline';/);
    expect(csp.site).toMatch(/connect-src 'self';/);

    type Summary = { views: number; entries: number; bots: number; days: { date: string; views: number; entries: number }[]; pages: [string, number][]; referrers: [string, number][]; countries: [string, number][]; devices: [string, number][]; browsers: [string, number][] };
    const { summarize } = (await import(pathToFileURL(infra('analytics.mjs')).href)) as { summarize: (r: Record<string, string>[], range: { from: string; to: string }) => Summary };
    const iphone = 'Mozilla/5.0%20(iPhone;%20CPU%20iPhone%20OS%2018_0%20like%20Mac%20OS%20X)%20AppleWebKit/605.1.15%20(KHTML,%20like%20Gecko)%20Version/18.0%20Mobile/15E148%20Safari/604.1';
    const mac = 'Mozilla/5.0%20(Macintosh;%20Intel%20Mac%20OS%20X%2010_15_7)%20AppleWebKit/537.36%20(KHTML,%20like%20Gecko)%20Chrome/140.0.0.0%20Safari/537.36';
    const at = (day: string) => String(Date.parse(`${day}T12:00:00Z`) / 1000);
    const log = (day: string, uri: string, more: Record<string, string> = {}) => ({ timestamp: at(day), 'cs-method': 'GET', 'cs(Host)': 'isostride.com', 'cs-uri-stem': uri, 'sc-status': '200', 'sc-content-type': 'text/html', 'cs(Referer)': '-', 'cs(User-Agent)': mac, 'c-country': 'PL', ...more });
    const s = summarize([
      log('2026-11-28', '/', { 'cs(Referer)': 'https://www.google.com/' }), // an entry from a search engine
      log('2026-11-28', '/pl', { 'cs(Referer)': 'https://isostride.com/', 'cs(User-Agent)': iphone, 'c-country': 'DE' }), // a page further on
      log('2026-11-28', '/index.html'), // an entry with no referrer
      log('2026-11-29', '/pl/', { 'sc-status': '304', 'sc-content-type': '-' }), // seen again, from the browser's cache
      log('2026-11-29', '/_next/static/chunks/a.js', { 'sc-content-type': 'application/javascript' }), // a file, not a page
      log('2026-11-29', '/pricing', { 'sc-status': '404' }), // no such page
      log('2026-11-29', '/', { 'cs(User-Agent)': 'Mozilla/5.0%20(compatible;%20Googlebot/2.1)' }), // a bot
      log('2026-11-29', '/', { 'cs-method': 'HEAD' }),
      log('2026-11-20', '/'), // before the range
    ], { from: '2026-11-28', to: '2026-11-30' });
    expect([s.views, s.entries, s.bots]).toEqual([4, 3, 1]);
    expect(s.days).toEqual([{ date: '2026-11-28', views: 3, entries: 2 }, { date: '2026-11-29', views: 1, entries: 1 }, { date: '2026-11-30', views: 0, entries: 0 }]);
    expect(s.pages).toEqual([['/', 2], ['/pl', 2]]);
    expect(s.referrers).toEqual([['(direct)', 2], ['google.com', 1]]);
    expect(s.countries).toEqual([['PL', 3], ['DE', 1]]);
    expect(s.devices).toEqual([['desktop', 3], ['mobile', 1]]);
    expect(s.browsers).toEqual([['Chrome', 3], ['Safari', 1]]);

    // The app's records (its own files, app/ of the bucket): its openings, those from the site by the site's page.
    const { summarizeApp } = (await import(pathToFileURL(infra('analytics.mjs')).href)) as { summarizeApp: (r: Record<string, string>[], range: { from: string; to: string }) => { opens: number; fromSite: number; days: { date: string; opens: number; fromSite: number }[]; sitePages: [string, number][]; referrers: [string, number][] } };
    const app = (day: string, uri: string, more: Record<string, string> = {}) => log(day, uri, { 'cs(Host)': 'd2wykfhmjwbogf.cloudfront.net', ...more });
    const records = [
      app('2026-11-28', '/', { 'cs(Referer)': 'https://isostride.com/' }), // the demo or the app opened from the site
      app('2026-11-29', '/', { 'cs(Referer)': 'https://isostride.com/pl' }),
      app('2026-11-29', '/run', { 'cs(Referer)': 'https://app.isostride.com/' }), // a reload inside the app
      app('2026-11-30', '/', { 'cs(Referer)': 'https://www.reddit.com/' }),
      app('2026-11-30', '/_next/static/chunks/a.js', { 'sc-content-type': 'application/javascript', 'cs(Referer)': 'https://app.isostride.com/' }),
    ];
    const a = summarizeApp(records, { from: '2026-11-28', to: '2026-11-30' });
    expect([a.opens, a.fromSite]).toEqual([4, 2]);
    expect(a.days).toEqual([{ date: '2026-11-28', opens: 1, fromSite: 1 }, { date: '2026-11-29', opens: 2, fromSite: 1 }, { date: '2026-11-30', opens: 1, fromSite: 0 }]);
    expect(a.sitePages).toEqual([['/', 1], ['/pl', 1]]);
    expect(a.referrers).toEqual([['reddit.com', 1]]);

    // Each distribution's records from its own folder of the bucket (a record names only the distribution's host, d….cloudfront.net).
    const { readLogs } = (await import(pathToFileURL(infra('analytics.mjs')).href)) as { readLogs: (dir: string, from: string, part: string) => Record<string, string>[] };
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logs-'));
    for (const part of ['site', 'app']) {
      const day = path.join(dir, 'AWSLogs', '1', 'CloudFront', part, '2026', '11', '28');
      fs.mkdirSync(day, { recursive: true });
      fs.writeFileSync(path.join(day, 'a.log'), JSON.stringify(log('2026-11-28', `/${part}`)));
    }
    expect(readLogs(dir, '2026-11-28', 'site').map((r) => r['cs-uri-stem'])).toEqual(['/site']);
    expect(readLogs(dir, '2026-11-28', 'app').map((r) => r['cs-uri-stem'])).toEqual(['/app']);
    fs.rmSync(dir, { recursive: true });
  });
});

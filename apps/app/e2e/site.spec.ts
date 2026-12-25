import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { recordMeasure } from './support';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** web-vitals, loaded by the test only (the site loads no script of the kind). */
const WEB_VITALS = [ROOT, path.resolve(ROOT, '../..')].map((d) => path.join(d, 'node_modules/web-vitals/dist/web-vitals.iife.js')).find((f) => fs.existsSync(f))!;
const SITE = 'http://localhost:4174/';

/**
 * The site's home page holds still (a layout shift of 0): no layout shift at
 * all while it loads and while it is read to its end (its screenshots loaded lazily on the way), on a
 * desktop and on a phone, with the system in its light and its dark scheme (the site is light in both:
 * the home page shows in the light scheme only); its largest paint within 2500 ms and no serious
 * accessibility violation.
 */
test.describe('Site without layout shift', () => {
  test('Site home page holds still', async ({ browser }) => {
    test.setTimeout(120_000);
    let cls = 0;
    let lcp = 0;
    let a11y = 0;
    for (const [width, height, colorScheme] of [[1280, 900, 'light'], [1280, 900, 'dark'], [390, 844, 'light']] as const) {
      const ctx = await browser.newContext({ viewport: { width, height }, colorScheme });
      const page = await ctx.newPage();
      await page.addInitScript({ content: `${fs.readFileSync(WEB_VITALS, 'utf8')}\nwindow.webVitals = webVitals;` });
      await page.addInitScript(() => {
        const w = window as any;
        w.__vitals = { CLS: 0, LCP: 0, shifts: [] as string[] };
        const start = () => {
          w.webVitals.onCLS((m: { value: number }) => { w.__vitals.CLS = Math.max(w.__vitals.CLS, m.value); }, { reportAllChanges: true });
          w.webVitals.onLCP((m: { value: number }) => { w.__vitals.LCP = Math.max(w.__vitals.LCP, m.value); }, { reportAllChanges: true });
        };
        if (w.webVitals) start(); else addEventListener('DOMContentLoaded', start);
        // What moved, to name it when the test fails.
        new PerformanceObserver((l) => {
          for (const e of l.getEntries() as any[]) if (!e.hadRecentInput) w.__vitals.shifts.push(`${e.value.toFixed(4)} ${(e.sources ?? []).map((s: any) => s.node?.nodeName + '.' + (s.node?.className ?? '')).join(', ')}`);
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto(SITE, { waitUntil: 'networkidle' });
      // Light whatever the system's scheme: its paper colour.
      expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(244, 245, 247)');
      // Read to the end, a screen at a time, as a visitor scrolls (the screenshots load on the way).
      for (let y = 0; y < (await page.evaluate(() => document.body.scrollHeight)); y += height * 0.8) {
        await page.evaluate((top) => window.scrollTo(0, top), y);
        await page.waitForTimeout(150);
      }
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(500);
      const v = await page.evaluate(() => (window as any).__vitals as { CLS: number; LCP: number; shifts: string[] });
      expect(v.shifts, `${width} ${colorScheme}: what shifted`).toEqual([]);
      cls = Math.max(cls, v.CLS);
      lcp = Math.max(lcp, v.LCP);
      const axe = await new AxeBuilder({ page }).analyze();
      a11y += axe.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').length;
      await ctx.close();
    }
    await recordMeasure('siteClsMax', Math.round(cls * 10000) / 10000);
    await recordMeasure('siteLcpMaxMs', Math.round(lcp));
    await recordMeasure('siteA11ySeriousViolations', a11y);
    expect(cls).toBe(0);
    expect(lcp).toBeLessThanOrEqual(2500);
    expect(a11y).toBe(0);
  });

  test('Site menu fits beside the logo', async ({ page }) => {
    // The header is one line and nothing is wider than the window, in both languages, where the menu shows and where it is hidden.
    for (const url of [SITE, `${SITE}pl`]) {
      for (const [width, menu] of [[1280, true], [1061, true], [1060, false], [900, false], [390, false]] as const) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto(url);
        await expect(page.locator('header nav')).toBeVisible({ visible: menu });
        const { wider, high } = await page.evaluate(() => ({ wider: document.documentElement.scrollWidth - document.documentElement.clientWidth, high: document.querySelector('header')!.getBoundingClientRect().height }));
        expect({ url, width, wider, oneLine: high < 80 }).toEqual({ url, width, wider: 0, oneLine: true });
      }
    }
  });

  test('Site gives the app version', async ({ page }) => {
    // The footer names the version of the app deployed with it (requirement "App version shown") and the release notes of that version.
    const version = JSON.parse(fs.readFileSync(path.resolve(ROOT, '../../package.json'), 'utf8')).version as string;
    await page.goto(SITE);
    const foot = page.locator('footer.foot');
    await expect(foot).toContainText(`IsoStride ${version.replace(/^(\d+\.\d+)\.0$/, '$1')} ·`);
    const tag = `v${version.replace(/^(\d+\.\d+)\.0$/, '$1')}`;
    await expect(foot.getByRole('link', { name: 'release notes' })).toHaveAttribute('href', `https://github.com/isostride/isostride/releases/tag/${tag}`);
  });

  test('Site gives the contact address', async ({ page }) => {
    // The footer of both languages links the domain's mailbox (requirement "Mail at the domain").
    for (const url of [SITE, `${SITE}pl`]) {
      await page.goto(url);
      await expect(page.locator('footer.foot').getByRole('link', { name: 'contact@isostride.com' })).toHaveAttribute('href', 'mailto:contact@isostride.com');
    }
  });

  test('Site gives the YouTube channel', async ({ page }) => {
    // The footer of both languages links IsoStride's channel (requirement "Site links the YouTube channel").
    for (const url of [SITE, `${SITE}pl`]) {
      await page.goto(url);
      await expect(page.locator('footer.foot').getByRole('link', { name: 'YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/@isostride');
    }
  });

  test('Site and app name Radical', async ({ page }) => {
    // The footer of both languages says Powered by radical.tools with Radical's mark (requirement "Powered by radical.tools").
    for (const [url, words] of [[SITE, 'Powered by'], [`${SITE}pl`, 'Napędzane przez']]) {
      await page.goto(url);
      const foot = page.locator('footer.foot');
      await expect(foot).toContainText(`${words} radical.tools`);
      const radical = foot.getByRole('link', { name: 'radical.tools' });
      await expect(radical).toHaveAttribute('href', 'https://radical.tools');
      await expect.poll(() => radical.locator('img[src="/radical.svg"]').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    }
  });
});

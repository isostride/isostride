import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addFromPicker, compareView, nav, openPicker, openRun, recordMeasure, setUpWithBlock, toSegments } from './support';

/** WCAG 2.2 AA rules axe checks automatically (ADR "Built with React"). */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The serious violations of a screen, or of a dialog over it (`within`: the page behind is dimmed). */
async function serious(page: Page, screen: string, within?: string) {
  const axe = new AxeBuilder({ page }).withTags(TAGS);
  const { violations } = await (within ? axe.include(within) : axe).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${screen}: ${v.id} (${v.impact}) ${v.nodes.length}× ${v.nodes[0]?.target.join(' ')}`);
}

test.describe('Accessible to WCAG 2.2 AA', () => {
  test('Page passes accessibility checks', async ({ page }) => {
    const found: string[] = [];
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      if (scheme === 'light') await setUpWithBlock(page);
      else await page.reload();
      for (const screen of ['Dashboard', 'Log', 'Plan', 'Workouts', 'Comparisons', 'Statistics', 'Fitness', 'Settings']) {
        await nav(page, screen);
        await page.getByRole('heading', { level: 1, name: screen }).waitFor();
        await page.waitForTimeout(200);
        found.push(...(await serious(page, `${screen} (${scheme})`)));
      }
      // The views of Compare on the block taken: Over time with its Y axis's menu open, the A/B split as series in
      // Distribution, a heatmap, Relation.
      await nav(page, 'Comparisons');
      await addFromPicker(page, /^1\.6 km northeast/);
      await page.getByRole('img', { name: /^Over time · / }).first().waitFor({ timeout: 30_000 });
      await page.locator('.axis-pick.y .axis-menu-button').first().click();
      found.push(...(await serious(page, `Compare · Over time (${scheme})`)));
      await page.keyboard.press('Escape');
      await compareView(page, 'Distribution');
      await page.getByRole('combobox', { name: 'Series', exact: true }).selectOption({ label: 'Shoes' });
      await page.getByRole('group', { name: 'Series shown' }).waitFor({ timeout: 30_000 });
      found.push(...(await serious(page, `Compare · Distribution, A/B (${scheme})`)));
      await page.getByRole('button', { name: 'Y axis: None' }).click();
      await page.getByRole('menuitemradio', { name: /^Heart rate/ }).click();
      await page.locator('.heat-cell').first().waitFor();
      found.push(...(await serious(page, `Compare · Distribution, heatmap (${scheme})`)));
      await compareView(page, 'Relation');
      await page.getByRole('img', { name: / against / }).first().waitFor();
      found.push(...(await serious(page, `Compare · Relation (${scheme})`)));
      // Performance: its overview, every view of every group, and the settings.
      await nav(page, 'Fitness');
      await page.locator('.map-node[data-model]').first().waitFor({ timeout: 60_000 });
      found.push(...(await serious(page, `Fitness · Overview (${scheme})`)));
      // With a model's "Why?" open: its assumptions, what it rests on, how to read it.
      await page.locator('.map-node[data-model="efforts"]').getByRole('button', { name: /^Why\?/ }).click();
      await page.getByRole('region', { name: /^Why:/ }).waitFor();
      found.push(...(await serious(page, `Fitness · Why (${scheme})`)));
      await page.keyboard.press('Escape');
      for (const [tab, views] of [['Load', ['Form', 'Weekly load', 'Intensity']], ['Capacity', ['Best efforts', 'Critical speed and power', 'Predictions and VDOT']], ['Aerobic', ['Efficiency', 'Decoupling', 'VO2max from heart rate']], ['Response', ['On VO2max from heart rate', 'On VDOT']], ['What if', ['An effort', 'Weeks of load']]] as const) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        for (const view of views) {
          await page.getByRole('radio', { name: view, exact: true }).click();
          await page.getByRole('group', { name: 'How far to trust this' }).waitFor();
          await page.waitForTimeout(200);
          found.push(...(await serious(page, `Fitness · ${tab} · ${view} (${scheme})`)));
        }
      }
      await nav(page, 'Settings');
      // The tabs of Settings, each.
      for (const tab of ['Data', 'Models', 'Metrics', 'Gears', 'Tags', 'Screens', 'Look & feel', 'Language & region', 'About']) {
        await page.getByRole('tab', { name: tab, exact: true }).click();
        await page.getByRole('tabpanel').getByRole('region', { name: tab }).waitFor();
        found.push(...(await serious(page, `Settings · ${tab} (${scheme})`)));
      }
      // The splash the logo opens.
      await page.locator('.sidebar .brand').click();
      await page.getByRole('dialog', { name: 'IsoStride' }).waitFor();
      await page.waitForTimeout(300);
      found.push(...(await serious(page, `Splash (${scheme})`, '.splash')));
      await page.keyboard.press('Escape');
      // The picker of the Analysis screen: its list.
      await nav(page, 'Comparisons');
      const dialog = await openPicker(page);
      found.push(...(await serious(page, `Picker list (${scheme})`)));
      await page.keyboard.press('Escape');
      // The Blocks screen, and the one editor of a block with the segments counted.
      await toSegments(page);
      found.push(...(await serious(page, `Segments (${scheme})`)));
      await page.getByRole('button', { name: 'New segment' }).click();
      await page.getByRole('dialog', { name: 'New segment' }).locator('.preview-count', { hasText: /efforts? in/ }).waitFor({ timeout: 30_000 });
      found.push(...(await serious(page, `Segment editor (${scheme})`)));
      await page.keyboard.press('Escape');
      await nav(page, 'Log');
      await openRun(page);
      await page.getByRole('img', { name: /^Run metrics · / }).waitFor();
      found.push(...(await serious(page, `Run (${scheme})`)));
    }
    await recordMeasure('a11ySeriousViolations', found.length);
    expect(found).toEqual([]);
  });
});

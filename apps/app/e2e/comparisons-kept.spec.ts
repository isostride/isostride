import { expect, test, type Page } from '@playwright/test';
import { WHOLE, madeHistory, madeRun, openMade, putRuns, readData, secondTab } from './support';

/** A comparison saved or pinned is the one that was on the screen: in another tab, on the Dashboard, after a new run, with a segment gone. */
const DEFINITIONS = '.isostride/user/block-definitions.json', SAVED = '.isostride/user/analyses.json', DASHBOARD = '.isostride/user/dashboard.json';
const SHOES = { gear: [{ id: 'g1', type: 'shoes', name: 'Alpha', from: '2026-09-01', to: '2026-10-22' }, { id: 'g2', type: 'shoes', name: 'Beta', from: '2026-10-23', to: null }] };

/** The values at the points of the chart in `box`, as their tooltips say them. */
async function values(page: Page, box: string): Promise<string[]> {
  const out: string[] = [], points = page.locator(`${box} svg circle`);
  await points.first().scrollIntoViewIfNeeded();
  for (let i = 0; i < await points.count(); i++) {
    const at = (await points.nth(i).boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    out.push((await page.locator(`${box} .tooltip .tip-value`).first().innerText()).trim());
    await page.mouse.move(5, 5);
  }
  return out;
}
async function save(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Save comparison' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name of the comparison').fill(name);
  await dialog.getByRole('button', { name: 'Save comparison' }).click();
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
}

test.describe('Comparisons kept', () => {
  test('One of Compare similar, saved, opens in another tab with its segments', async ({ page }) => {
    await openMade(page, madeHistory(10));
    await page.goto('/run?id=20261104-070000&from=120&to=500');
    await page.getByRole('link', { name: 'Compare similar' }).click();
    await page.locator('.stacked svg circle').first().waitFor();
    const chips = await page.locator('.item-chip').allInnerTexts(), points = await page.locator('.stacked svg circle').count();
    expect(chips.length).toBeGreaterThan(0);
    await save(page, 'Promenade');
    const next = await secondTab(page);
    await page.close();
    await next.goto('/compare');
    await next.getByRole('button', { name: 'Open Promenade' }).click();
    await expect(next.locator('.item-chip')).toHaveText(chips.map((c) => new RegExp(c.split('\n')[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
    await expect(next.locator('.stacked svg circle')).toHaveCount(points);
  });

  test('Pinned, it shows on the Dashboard the values, the series and the view it had', async ({ page }) => {
    await openMade(page, madeHistory(14), { [DEFINITIONS]: { definitions: [WHOLE] }, '.isostride/user/gear.json': SHOES });
    await page.goto(`/compare?items=b:${WHOLE.id}:0&m=heartRate`);
    await expect(page.locator('.stacked svg circle')).toHaveCount(14);
    const shown = await values(page, '.stacked');
    await page.getByRole('button', { name: /^Pin / }).click();
    await expect.poll(async () => (await readData(page, DASHBOARD)).tiles?.length ?? 0).toBeGreaterThan(0);
    await page.goto('/dashboard');
    await expect(page.locator('.dash-compare svg circle')).toHaveCount(14);
    expect(await values(page, '.dash-compare')).toEqual(shown);
    // Saved as a distribution of the two pairs of shoes, its tile is that too.
    await page.goto(`/compare?items=b:${WHOLE.id}:0&m=heartRate&series=shoes&v=dist`);
    await expect(page.locator('.series-key').first()).toContainText('Alpha');
    await save(page, 'Alpha and Beta');
    await page.goto('/compare');
    await page.getByRole('button', { name: 'Pin Alpha and Beta to the dashboard' }).click();
    await expect.poll(async () => JSON.stringify((await readData(page, DASHBOARD)).tiles ?? [])).toContain('analysis');
    await page.goto('/dashboard');
    const tile = page.getByRole('region', { name: 'Alpha and Beta' });
    await expect(tile).toContainText('Alpha · 7 efforts');
    await expect(tile).toContainText('Beta · 7 efforts');
  });

  test('A run imported while the Dashboard is open comes to the tile of a comparison too', async ({ page }) => {
    await openMade(page, madeHistory(6), {
      [DEFINITIONS]: { definitions: [WHOLE] },
      [DASHBOARD]: { tiles: [{ id: `segment:${WHOLE.id}`, kind: 'segment', ref: WHOLE.id }, { id: 'compare:x', kind: 'compare', ref: `items=b:${WHOLE.id}:0&m=heartRate`, name: 'Over time · Whole runs' }] },
    });
    await page.goto('/dashboard');
    await expect(page.locator('.dash-compare svg circle')).toHaveCount(6);
    await putRuns(page, { 'new.fit': madeRun('2026-11-25T07:00:00.000Z', [{ seconds: 1200, speed: 3, hr: 135 }]) });
    await page.reload();
    await expect(page.locator('.dash-segment .dash-stats dd').first()).toHaveText('7', { timeout: 40_000 });
    await expect(page.locator('.dash-compare svg circle')).toHaveCount(7);
  });

  test('A segment on the Dashboard with no effort yet shows its first ones as they come', async ({ page }) => {
    await openMade(page, {}, { [DEFINITIONS]: { definitions: [WHOLE] }, [DASHBOARD]: { tiles: [{ id: `segment:${WHOLE.id}`, kind: 'segment', ref: WHOLE.id }] } });
    await page.goto('/dashboard');
    await expect(page.getByText('No effort yet.')).toBeVisible();
    await putRuns(page, madeHistory(2));
    // Back to the app from the program the files were copied with
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await expect(page.locator('.dash-segment .dash-stats dd').first()).toHaveText('2', { timeout: 2500 });
    }).toPass({ timeout: 40_000 });
    await expect(page.locator('.dash-segment svg circle')).toHaveCount(2);
  });

  test('A saved comparison whose segment was deleted says so, on its screen and on the Dashboard', async ({ page }) => {
    await openMade(page, madeHistory(6), {
      [DEFINITIONS]: { definitions: [WHOLE] },
      [SAVED]: { analyses: [{ id: 'an-1', name: 'Autumn', query: `items=b:${WHOLE.id}:0&m=heartRate`, savedAt: '2026-11-01T08:00:00.000Z' }] },
      [DASHBOARD]: { tiles: [{ id: 'analysis:an-1', kind: 'analysis', ref: 'an-1' }] },
    });
    await page.goto('/segments');
    await page.getByRole('button', { name: 'Edit Whole runs' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await page.locator('.confirm-dialog').getByRole('button', { name: 'Delete' }).click();
    await page.getByText('No segment yet').waitFor();
    await page.goto('/compare');
    await page.getByRole('button', { name: 'Open Autumn' }).click();
    const GONE = 'A segment of this comparison was deleted: it is left out.';
    await expect(page.getByText(GONE)).toBeVisible();
    await page.goto('/dashboard');
    await expect(page.locator('.dash-compare')).toContainText(GONE);
  });
});

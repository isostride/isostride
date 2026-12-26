import { expect, test, type Page } from '@playwright/test';
import { WHOLE, madeHistory, openMade, readData, secondTab } from './support';

/** The app open in two tabs on one folder: what one of them adds stays when the other, which read the files before, changes something of its own. */
const GEAR = '.isostride/user/gear.json', PLAN = '.isostride/user/plan.json', DASHBOARD = '.isostride/user/dashboard.json';
const EASY = { id: 'easy', name: 'Easy run', description: '', sport: 'run', sections: [{ kind: 'run', target: 'time', value: 2400 }] };

test.describe('Two tabs on one folder', () => {
  test('Gear added and workouts planned in both are all kept', async ({ page }) => {
    await openMade(page, madeHistory(1), { [PLAN]: { library: [EASY], schedule: [], plans: [], applied: [] } });
    const other = await secondTab(page);
    for (const p of [page, other]) { await p.goto('/settings?tab=gears'); await p.getByLabel('Gear name').waitFor(); }
    const add = async (p: Page, name: string) => {
      await p.getByLabel('Gear name').fill(name);
      await p.locator('.gear-add input[type=date]').first().fill('2026-11-01');
      await p.getByRole('button', { name: 'Add gear', exact: true }).click();
      await expect(p.locator('.gear-name-text', { hasText: name })).toBeVisible();
    };
    const gear = async () => ((await readData(page, GEAR)).gear ?? []).map((g: { name: string }) => g.name).sort();
    await add(page, 'Racing flats');
    await expect.poll(gear).toEqual(['Racing flats']);
    await add(other, 'Trail shoes');
    await expect.poll(gear).toEqual(['Racing flats', 'Trail shoes']);

    for (const p of [page, other]) { await p.goto('/workouts'); await p.getByLabel('The day to put it on').waitFor(); }
    const plan = async (p: Page, day: string) => { await p.getByLabel('The day to put it on').fill(day); await p.getByRole('button', { name: 'Put on the day' }).click(); };
    const days = async () => ((await readData(page, PLAN)).schedule ?? []).map((x: { day: string }) => x.day);
    await plan(page, '2026-11-30');
    await expect.poll(days).toEqual(['2026-11-30']);
    await plan(other, '2026-11-28');
    await expect.poll(days).toEqual(['2026-11-28', '2026-11-30']);
  });

  test('A chart pinned in one tab stays when the tiles are moved in the other', async ({ page }) => {
    await openMade(page, madeHistory(6), { '.isostride/user/block-definitions.json': { definitions: [WHOLE] } });
    await page.goto('/dashboard');
    await page.locator('.dash-tile').first().waitFor();
    const other = await secondTab(page);
    await other.goto(`/compare?items=b:${WHOLE.id}:0&m=heartRate`);
    await other.getByRole('button', { name: /^Pin / }).click();
    const kinds = async () => ((await readData(page, DASHBOARD)).tiles ?? []).map((x: { kind: string }) => x.kind);
    await expect.poll(kinds).toContain('compare');
    await page.getByRole('button', { name: 'Customize' }).click();
    await page.getByRole('button', { name: 'Move Last run up' }).click();
    await expect(page.locator('.dash-compare')).toBeVisible();
    expect(await kinds()).toContain('compare');
  });
});

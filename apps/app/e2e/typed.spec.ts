import { expect, test, type Page } from '@playwright/test';
import { TEST_NOW, madeHistory, madeRun, openMade, readData } from './support';

/** What the runner typed is what is kept: key by key, in one unit and then another, on a day that has something already. */
const PLAN = '.isostride/user/plan.json', SETTINGS = '.isostride/user/settings.json';
const easy = (id: string, name = id, step: object = {}) => ({ id, name, description: '', sport: 'run', sections: [{ kind: 'run', target: 'distance', value: 8000, ...step }] });
/** As from the keyboard: the text of the field marked, the new one typed over it. */
async function typeOver(page: Page, label: string, text: string): Promise<void> {
  const field = page.getByLabel(label, { exact: true });
  await field.click();
  await field.press('ControlOrMeta+a');
  await field.pressSequentially(text, { delay: 60 });
}

test.describe('Kept as typed', () => {
  test('A plan made longer key by key keeps its workouts; made shorter, it asks before any of them goes', async ({ page }) => {
    const plan = { id: 'plan-1', name: 'Autumn 10K', overview: '', weeks: 8, phases: [{ phase: 'base', weeks: 4 }, { phase: 'build', weeks: 4 }], days: Array.from({ length: 8 }, (_, w) => ({ day: w * 7 + 1, workouts: [easy(`w${w}`, `Tempo ${w + 1}`)] })) };
    await openMade(page, madeHistory(1), { [PLAN]: { library: [], schedule: [], plans: [plan], applied: [] } });
    const kept = async () => { const p = (await readData(page, PLAN)).plans[0]; return [p.weeks, p.days.reduce((n: number, d: { workouts: object[] }) => n + d.workouts.length, 0)]; };
    await page.goto('/plan');
    await page.getByRole('button', { name: 'Details…' }).click();
    const weeks = page.getByRole('dialog', { name: 'Details of the plan' }).getByLabel('Weeks', { exact: true });
    await weeks.waitFor();
    await typeOver(page, 'Weeks', '12');
    await weeks.press('Enter');
    await expect.poll(kept).toEqual([12, 8]);
    await typeOver(page, 'Weeks', '6');
    await weeks.press('Enter');
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('The weeks taken off hold 2 workouts: they go with them.');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(weeks).toHaveValue('12');
    expect(await kept()).toEqual([12, 8]);
    await typeOver(page, 'Weeks', '6');
    await weeks.press('Enter');
    await question.getByRole('button', { name: 'Shorten' }).click();
    await expect.poll(kept).toEqual([6, 6]);
  });

  test('A slower range of pace typed from its fastest end is kept as typed', async ({ page }) => {
    await openMade(page, madeHistory(1), { [PLAN]: { library: [easy('w-1', 'Marathon pace', { intensity: { metric: 'pace', range: [240, 250] } })], schedule: [], plans: [], applied: [] } });
    const range = async () => (await readData(page, PLAN)).library[0].sections[0].intensity.range;
    const save = () => page.getByRole('region', { name: 'Workout', exact: true }).getByRole('button', { name: 'Save', exact: true }).click();
    await page.goto('/workouts');
    await typeOver(page, 'Fastest pace', '5:00');
    await typeOver(page, 'Slowest pace', '5:10');
    await save();
    await expect.poll(range).toEqual([300, 310]);
    // Typed the wrong way round, the ends change places once the range is left.
    await typeOver(page, 'Fastest pace', '6:00');
    await page.getByLabel('Name', { exact: true }).first().click();
    await expect(page.getByLabel('Fastest pace')).toHaveValue('5:10');
    await expect(page.getByLabel('Slowest pace')).toHaveValue('6:00');
  });

  test('A bin of 10 s/km reads 10 after it is kept', async ({ page }) => {
    await openMade(page, madeHistory(1));
    await page.goto('/settings?tab=screens');
    await page.getByRole('radiogroup', { name: 'Screens' }).getByRole('radio', { name: /Compar/ }).click();
    const field = page.locator('#bin-speed');
    await field.click();
    await field.pressSequentially('10');
    await field.press('Enter');
    await expect.poll(async () => (await readData(page, '.isostride/user/screens.json')).bins?.speed).toBe(10);
    await page.reload();
    await expect(field).toHaveValue('10');
  });

  test('An entry moved to a day that has one of its kind asks before it takes its place', async ({ page }) => {
    const weights = [{ day: '2026-11-18', kind: 'weight', value: 70, note: 'fasted' }, { day: '2026-11-20', kind: 'weight', value: 72.4 }];
    await openMade(page, madeHistory(1), { [SETTINGS]: { schemaVersion: 1, measurements: weights } });
    const kept = async () => (await readData(page, SETTINGS)).measurements.map((m: { day: string; value: number }) => `${m.day} ${m.value}`);
    await page.goto('/?day=2026-11-20');
    const move = async () => {
      await page.getByRole('button', { name: 'Edit Body weight' }).click();
      await page.locator('.measure-form input[type=date]').fill('2026-11-18');
      await page.locator('.measure-form').getByRole('button', { name: 'Save', exact: true }).click();
    };
    await move();
    const question = page.getByRole('alertdialog');
    await expect(question).toContainText('already has Body weight: 70');
    await question.getByRole('button', { name: 'Cancel' }).click();
    expect(await kept()).toEqual(['2026-11-18 70', '2026-11-20 72.4']);
    await page.reload();
    await move();
    await question.getByRole('button', { name: 'Replace' }).click();
    await expect.poll(kept).toEqual(['2026-11-18 72.4']);
  });
});

test.describe('The day it is', () => {
  test('The Log left open overnight has the new day, and on Monday the new week', async ({ page }) => {
    await openMade(page, madeHistory(3));
    // From Thursday noon to Sunday evening, then to Monday morning
    const later = async (hours: number) => { await page.clock.fastForward(hours * 3_600_000); await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); }); };
    await page.goto('/');
    await page.getByRole('radio', { name: 'Calendar' }).click();
    const today = page.locator('.cal-day.today .cal-date'), week = page.locator('.cal-week.current');
    await expect(today).toContainText('26');
    await later(81);
    await expect(today).toContainText('29');
    await expect(week).toHaveAttribute('data-week', '2026-11-23');
    await later(11);
    await expect(today).toContainText('30');
    await expect(week).toHaveAttribute('data-week', '2026-11-30');
    expect(TEST_NOW.getDate()).toBe(26);
  });

  test.describe('West of Greenwich', () => {
    test.use({ timezoneId: 'America/New_York' });
    test('An evening run is in the week and the month it was run in, on every screen', async ({ page }) => {
      // Sunday 22 November at 20:00 there is Monday in UTC; Saturday 31 October at 20:00 is in November
      await openMade(page, { 'a.fit': madeRun('2026-11-23T01:00:00Z', [{ seconds: 3000, speed: 3, hr: 140 }]), 'b.fit': madeRun('2026-11-24T01:00:00Z', [{ seconds: 1000, speed: 3, hr: 140 }]), 'c.fit': madeRun('2026-11-01T00:00:00Z', [{ seconds: 1000, speed: 3, hr: 140 }]) },
        { '.isostride/user/gear.json': { gear: [{ id: 'g1', name: 'Racing flats', type: 'shoes', from: '2026-10-01', to: null }] } });
      await page.goto('/');
      await page.getByRole('radio', { name: 'Calendar' }).click();
      await expect(page.locator('.cal-week[data-week="2026-11-23"] .cal-total')).toContainText('3.0');
      await page.goto('/plan');
      await expect(page.locator('.load-ahead-figures > div', { hasText: 'This week, run' })).toContainText('3.0 km');
      await page.goto('/settings?tab=gears');
      await page.getByRole('button', { name: 'Edit Racing flats' }).click();
      const months = page.locator('.gear-months svg');
      await expect(months).toHaveAttribute('aria-label', 'October 2026 3 km, November 2026 12 km');
    });
  });
});

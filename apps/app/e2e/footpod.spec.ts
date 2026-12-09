import { expect, test } from '@playwright/test';
import { fitFiles, importDone, openWithFolder, readText } from './support';

/**
 * The foot pod's accuracy in Settings, Gears (need "Foot pod accuracy"): the Stryd added to the gear from the runs
 * holding its metrics, its runs judged against their GPS, each with its error, the switch that writes them corrected,
 * and a run's page saying where its pace comes from, set there to the watch's own.
 */
test.describe('Foot pod accuracy', () => {
  test('Foot pod correction switched in Settings', async ({ page }) => {
    // An import of three runs, then their correction.
    test.setTimeout(240_000);
    await openWithFolder(page, await fitFiles(3));
    await importDone(page);
    // The foot pod in Settings › Gears (the runner's "moze to przeniesc do sperzetu ... w settings ?").
    await page.getByRole('tab', { name: 'Gears' }).click();
    const gears = page.getByRole('region', { name: 'Gears' });
    // No foot pod in the gear yet: the runs holding a Stryd's metrics offer it, with their dates ("doloz styda do listy sprzetu").
    await gears.getByRole('button', { name: 'Add Stryd to gear' }).click();
    await expect(gears.locator('.gear-row').filter({ hasText: 'Stryd' })).toContainText(/no shoes: \+\d+(\.\d)? %/, { timeout: 90_000 });
    expect(JSON.parse(await readText(page, '.isostride/user/gear.json')).gear).toEqual([expect.objectContaining({ name: 'Stryd', type: 'footPod' })]);
    // The Stryd opened by its pencil ("gdy klikne na stryd pojawia sie" its accuracy), in its one window with its fields
    // ("mam teraz 2 tryby edycji ... bezsensu", "zostaw tylko przycisk edytuj po prawej"): its runs and its error by the GPS.
    await gears.getByRole('button', { name: 'Edit Stryd' }).click();
    const card = page.getByRole('dialog', { name: 'Edit Stryd' });
    await expect(card.getByRole('textbox', { name: 'Name' })).toHaveValue('Stryd');
    await expect(card.locator('.gear-figure').filter({ hasText: 'Runs' })).toContainText('3');
    const watch = card.locator('.footpod-watch');
    await expect(watch).toHaveCount(1);
    await expect(watch).toContainText('COROS PACE 4');
    await expect(watch.locator('.footpod-error')).toHaveText(/^\+\d+(\.\d)? %$/);
    // Each pair of shoes apart ("rozgraniczaj tylko buty i sam licz z gps blad"): here none, its error and how to change the factor.
    await expect(card.locator('.footpod-shoes tbody tr')).toHaveCount(1);
    await expect(card.locator('.footpod-shoes tbody tr')).toContainText(/no shoes.*\+\d+(\.\d)? %.*lower by \d+(\.\d)? %/);
    await card.getByText('Each run (3)').click();
    await expect(card.locator('.footpod-runs tbody tr')).toHaveCount(3);
    await expect(card.locator('.footpod-runs tbody tr').first()).toContainText('the GPS');

    const index = async () => JSON.parse(await readText(page, '.isostride/derived/runs-index.json')) as { runs: { id: string; distance: number }[] };
    const before = await index();
    // The correction switched among the pod's fields, saved with them.
    await card.getByRole('checkbox', { name: /Correct pace and distance/ }).check();
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card).toHaveCount(0);
    await expect(async () => {
      const after = await index();
      expect(after.runs.length).toBe(before.runs.length);
      for (const r of after.runs) expect(r.distance).toBeLessThan(before.runs.find((b) => b.id === r.id)!.distance * 0.98);
    }).toPass({ timeout: 90_000 });
    expect(JSON.parse(await readText(page, '.isostride/user/settings.json')).podCorrection).toBe(true);
    // Opened again, the correction is on.
    await gears.getByRole('button', { name: 'Edit Stryd' }).click();
    await expect(card.getByRole('checkbox', { name: /Correct pace and distance/ })).toBeChecked();
    await card.getByRole('button', { name: 'Cancel' }).click();

    // The run's page says where its pace comes from, and it is set to the watch's own there (requirement "Speed source of a run").
    const id = before.runs[0].id;
    await page.goto(`/run?id=${id}`);
    const source = page.locator('.run-source');
    await expect(source).toHaveText(/^Pace from Stryd · corrected \+\d+(\.\d)? %$/);
    await page.getByRole('button', { name: 'Tags and note' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Pace and distance from').selectOption({ label: 'The watch (no foot pod)' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(source).toHaveText('Pace from the watch', { timeout: 60_000 });
    await expect(async () => {
      expect((await index()).runs.find((r) => r.id === id)!.distance).toBe(before.runs[0].distance);
    }).toPass({ timeout: 30_000 });
  });
});

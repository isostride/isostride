import { expect, test } from '@playwright/test';
import { fitFiles, importDone, openWithFolder, readText } from './support';

/**
 * The foot pod's accuracy in Settings, Data (need "Foot pod accuracy"): the runs of a Stryd judged against their
 * GPS, each with its error, and the switch that rebuilds them corrected.
 */
test.describe('Foot pod accuracy', () => {
  test('Foot pod correction switched in Settings', async ({ page }) => {
    // An import of three runs, then their rebuild.
    test.setTimeout(240_000);
    await openWithFolder(page, await fitFiles(3));
    await importDone(page);
    const card = page.getByRole('region', { name: 'Foot pod' });
    // The PACE 4's Stryd: too long, by the GPS of its three runs.
    const watch = card.locator('.footpod-watches tbody tr');
    await expect(watch).toHaveCount(1);
    await expect(watch).toContainText('COROS PACE 4');
    await expect(watch.locator('td').nth(2)).toHaveText(/^\+\d+(\.\d)? %$/);
    await card.getByText('Each run (3)').click();
    await expect(card.locator('.footpod-runs tbody tr')).toHaveCount(3);
    await expect(card.locator('.footpod-runs tbody tr').first()).toContainText('the GPS');

    const index = async () => JSON.parse(await readText(page, '.isostride/derived/runs-index.json')) as { runs: { id: string; distance: number }[] };
    const before = await index();
    await card.getByRole('checkbox', { name: /Correct pace and distance/ }).check();
    await expect(card.getByRole('checkbox', { name: /Correct pace and distance/ })).toBeEnabled({ timeout: 90_000 });
    await expect(async () => {
      const after = await index();
      expect(after.runs.length).toBe(before.runs.length);
      for (const r of after.runs) expect(r.distance).toBeLessThan(before.runs.find((b) => b.id === r.id)!.distance * 0.98);
    }).toPass({ timeout: 90_000 });
    expect(JSON.parse(await readText(page, '.isostride/user/settings.json')).podCorrection).toBe(true);
  });
});

import { expect, test } from '@playwright/test';
import { compareView, setUpWithBlock } from './support';

test.describe('A/B comparison', () => {
  test('Split by a field as series', async ({ page }) => {
    await setUpWithBlock(page);
    // A/B is no screen of the navigation, nor a tab of its own: a segment's efforts split by a field of their context, as
    // series side by side in a view of Compare.
    await expect(page.locator('.sidebar').getByRole('link', { name: /A\/B comparison$/ })).toHaveCount(0);
    const block = new URL(page.url()).searchParams.get('items')!.split(':')[1];
    await compareView(page, 'Distribution');
    await expect(page).toHaveURL(/[?&]v=dist/);
    // The series: the segments and runs added at first, then the values of a field (the shoes) of the segment's efforts.
    const series = page.getByRole('combobox', { name: 'Series', exact: true });
    await expect(series.locator('option:checked')).toHaveText('Segments and runs added');
    await series.selectOption({ label: 'Shoes' });
    await expect(page).toHaveURL(/[?&]series=shoes/);
    // A key for each pair of shoes, each a series of bars of its own; no verdict, no interval.
    const keys = page.getByRole('group', { name: 'Series shown' }).locator('.series-key');
    await expect(keys).toHaveCount(2, { timeout: 30_000 });
    await expect(keys.filter({ hasText: 'Shoes May' })).toHaveCount(1);
    await expect(keys.filter({ hasText: 'Shoes June' })).toHaveCount(1);
    const bars = page.locator('.dist-bar');
    await expect.poll(async () => new Set(await bars.evaluateAll((bs) => bs.map((b) => b.getAttribute('data-group')))).size).toBe(2);
    await expect(page.getByText(/95% interval/)).toHaveCount(0);
    // A key hides its series, and shows it again.
    const may = keys.filter({ hasText: 'Shoes May' });
    await may.click();
    await expect(may).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => new Set(await bars.evaluateAll((bs) => bs.map((b) => b.getAttribute('data-group')))).size).toBe(1);
    await may.click();
    await expect(may).toHaveAttribute('aria-pressed', 'true');

    // An old link of the A/B screen, and of the A/B tab, opens the distribution of its segment.
    await page.goto(`/compare?def=${block}`);
    await expect(page).toHaveURL(new RegExp(`/compare\\?items=b%3A${block}%3A0&tab=ab|/compare\\?items=b:${block}:0&tab=ab`));
    await expect(page.getByRole('tablist', { name: 'Chart' }).getByRole('tab', { name: 'Distribution' })).toHaveAttribute('aria-selected', 'true', { timeout: 30_000 });
    await expect(page.getByRole('img', { name: /^Distribution · / })).toBeVisible({ timeout: 30_000 });
  });
});

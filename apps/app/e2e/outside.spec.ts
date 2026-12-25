import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { fitFiles, importAll, openWithFolder, putText, readText } from './support';

/**
 * The folder changed by another program while the app is open, as the MCP server changes it (scenario "A change from
 * outside shown in the open app"; ADR "Logic shared by the app and the MCP server"): the screen shows it with a word
 * about it and no reload, and not under the hands of a runner who is writing: once they are done.
 */
const NOTES = '.isostride/user/day-notes.json';
const CHANGED = 'Your data was changed outside the app: shown as it is now.';

/** Changes the notes as the server does: the file, then the marker that says it. */
async function fromOutside(page: Page, notes: Record<string, string>, id: string): Promise<void> {
  await putText(page, NOTES, JSON.stringify({ notes }));
  await putText(page, '.isostride/outside.json', JSON.stringify({ id }));
}

async function openCalendar(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openWithFolder(page, await fitFiles(6, '2026-11-02'));
  await importAll(page);
  await page.getByRole('radio', { name: 'Calendar' }).click();
  const cell = page.getByRole('region', { name: 'Calendar of runs' }).locator('.cal-day:not(.other)').filter({ has: page.locator('.run-tile') }).first();
  // The day of the first run, read off the name of its button.
  await cell.hover();
  await expect(cell.getByRole('button', { name: /^Measurements and note of / })).toBeVisible();
  return cell;
}

test.describe('Changed outside the app', () => {
  test('A change from outside shown in the open app', async ({ page }) => {
    const day = await openCalendar(page);
    await fromOutside(page, { '2026-11-03': 'Bad night', '2026-11-05': 'Travelling' }, 'one');
    await expect(page.getByText(CHANGED)).toBeVisible({ timeout: 10_000 });
    const calendar = page.getByRole('region', { name: 'Calendar of runs' });
    await expect(calendar.locator('.note-chip')).toHaveText(['Bad night', 'Travelling']);
    await expect(day).toBeVisible();
    // Taken back from outside, it is gone from the screen too.
    await fromOutside(page, { '2026-11-05': 'Travelling' }, 'two');
    await expect(calendar.locator('.note-chip')).toHaveText(['Travelling'], { timeout: 10_000 });
  });

  test('A change from outside waits for a window to close', async ({ page }) => {
    const day = await openCalendar(page);
    await day.getByRole('button', { name: /^Measurements and note of / }).click();
    const dialog = page.getByRole('dialog');
    const note = dialog.getByRole('textbox', { name: 'Note', exact: true });
    await note.fill('Ill, a cold');
    await fromOutside(page, { '2026-11-20': 'Travelling' }, 'one');
    // Longer than the app takes to look: the window stands with what was typed.
    await page.waitForTimeout(5000);
    await expect(note).toHaveValue('Ill, a cold');
    await expect(page.getByText(CHANGED)).toHaveCount(0);
    await page.keyboard.press('Escape');
    // Both are there, the newest week first: what came from outside and what the runner wrote meanwhile.
    await expect(page.getByText(CHANGED)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('region', { name: 'Calendar of runs' }).locator('.note-chip')).toHaveText(['Travelling', 'Ill, a cold']);
  });

  test('A Motion setting changed from outside while another is typed stays, and so does the other', async ({ page }) => {
    const FILE = '.isostride/user/motion.json', kept = async () => JSON.parse((await readText(page, FILE).catch(() => '')) || '{}') as Record<string, unknown>;
    await openWithFolder(page, await fitFiles(1));
    await page.goto('/settings?tab=motion');
    const height = page.getByLabel('Height');
    await height.fill('178');
    await expect.poll(async () => (await kept()).heightCm).toBe(178);
    const score = { 'cadence.from': 175, 'cadence.to': 195, 'weight.Cadence': 5 };
    await putText(page, FILE, JSON.stringify({ ...(await kept()), view: 'side', score }));
    await putText(page, '.isostride/outside.json', JSON.stringify({ id: 'one' }));
    await page.waitForTimeout(3000);
    await height.fill('179');
    await expect.poll(kept).toMatchObject({ heightCm: 179, view: 'side', score });
    await height.blur();
    await expect(page.getByText(CHANGED)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByLabel('Cadence, from')).toHaveValue('175');
    await expect(height).toHaveValue('179');
  });

  test('The form of a new analysis stays as filled in when something is changed from outside', async ({ page }) => {
    await openWithFolder(page, await fitFiles(1));
    await putText(page, '.isostride/user/motion.json', JSON.stringify({ heightCm: 178 }));
    await page.goto('/motion?view=new');
    await page.locator('.motion input[type=file]').setInputFiles(path.join(import.meta.dirname, '../tests/fixtures/motion.webm'));
    const form = page.locator('.motion form'), height = form.getByLabel('Height');
    await expect(height).toHaveValue('178');
    await height.fill('165');
    await form.getByRole('button', { name: 'Side', exact: true }).click();
    await form.getByRole('button', { name: 'Left', exact: true }).click();
    await fromOutside(page, { '2026-11-03': 'Bad night' }, 'one');
    await expect(page.getByText(CHANGED)).toBeVisible({ timeout: 10_000 });
    await expect(height).toHaveValue('165');
    for (const name of ['Side', 'Left']) await expect(form.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.video-preview')).toContainText('motion.webm');
  });
});

import { expect, test, type Page } from '@playwright/test';
import { fitFiles, importAll, openWithFolder, putText } from './support';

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
});

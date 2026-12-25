import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { fitFiles, nav, openWithFolder } from './support';

/**
 * An analysis from the video on, with the networks and the graphics card: in the installed Chrome, since the browser of the
 * tests has neither the decoder of a phone's videos nor WebGPU. The networks (470 MB) and the video of a runner are test
 * data of this computer (test_data/motion); where they are not, as in the pipeline, it is left out.
 */
const DATA = path.join(path.dirname(fileURLToPath(import.meta.url)), '../test_data/motion'), VIDEO = path.join(DATA, 'films/test_scenario_1.mp4');
const here = fs.existsSync(VIDEO) && fs.existsSync(path.join(DATA, 'models')) && fs.readdirSync(path.join(DATA, 'models')).length >= 2;
test.skip(!here, 'the networks and the video are not on this computer');
test.use({ channel: 'chrome', launchOptions: { args: ['--enable-unsafe-webgpu'], ignoreDefaultArgs: ['--disable-gpu'] } });

test('A video is analysed in the browser and opens with its charts, metrics and score', async ({ page }) => {
  test.setTimeout(150_000);
  const refused: string[] = [], away: string[] = [];
  page.on('console', m => { if (/content security policy|refused to/i.test(m.text())) refused.push(m.text()); });
  page.on('request', r => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) away.push(r.url()); });
  await openWithFolder(page, await fitFiles(1));
  await page.goto('/motion?view=new');
  await page.locator('.motion input[type=file]').setInputFiles(VIDEO);
  await page.getByLabel('Height').fill('178');
  // Stopped, it is no failure
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  await page.locator('.motion .task-steps').getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.motion form')).toBeVisible();
  await expect(page.locator('.motion .failed')).toHaveCount(0);
  // The depth network is not here: the rest of the analysis stands without it
  await page.getByRole('checkbox', { name: /^Depth map/ }).check();
  await page.getByRole('button', { name: 'Analyse', exact: true }).click();
  // Another screen meanwhile does not stop it
  await nav(page, 'Log');
  await nav(page, 'Motion');
  await page.locator('.motion .entry, .motion a[href*="view=new"]').first().waitFor({ timeout: 100_000 });
  await page.locator('.motion .entry').first().click({ timeout: 100_000 });
  await page.locator('.plot path').first().waitFor();
  await expect(page.locator('.motion .tiles .card').first()).toHaveText(/^1[6-9]\d/);
  await expect(page.locator('.motion .score')).toContainText('/ 100');
  await expect(page.locator('.motion')).toContainText('The depth map could not be made');
  await expect(page.locator('.motion .metric-groups')).toContainText(/Thigh\s*\d+\.\d cm/);
  expect(refused).toEqual([]);
  expect(away).toEqual([]);
});

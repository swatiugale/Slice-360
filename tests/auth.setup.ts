import { test as setup, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { STORAGE_STATE } from '../playwright.config';
import { ENV } from '../src/env';

/**
 * Sign-in uses a phone number and a one-time SMS code, so it cannot be automated.
 * The first run opens a browser window: sign in yourself (phone number → SMS code).
 * The session is saved to .auth/user.json and reused until it expires.
 */
setup('sign in once and save the session', async ({ browser, baseURL }) => {
  fs.mkdirSync(path.dirname(STORAGE_STATE), { recursive: true });

  if (fs.existsSync(STORAGE_STATE)) {
    const ctx = await browser.newContext({ storageState: STORAGE_STATE, baseURL });
    const page = await ctx.newPage();
    await page.goto('/app/home');
    const stillSignedIn = await page
      .getByRole('button', { name: 'Ask anything' })
      .waitFor({ timeout: 25_000 })
      .then(() => true)
      .catch(() => false);
    await ctx.close();
    if (stillSignedIn) return;
  }

  if (process.env.CI) throw new Error('No valid session in .auth/user.json. Run "npm run auth" on a machine with a screen first.');

  const ctx = await browser.newContext({ baseURL });
  const page = await ctx.newPage();
  await page.goto('/');
  // eslint-disable-next-line no-console
  console.log(
    `\n>>> Sign in to Slice OS in the browser window (phone number, then the SMS code).` +
      `\n>>> Waiting up to ${ENV.loginTimeoutMs / 60_000} minutes…\n`,
  );
  await expect(page.getByRole('button', { name: 'Ask anything' })).toBeVisible({ timeout: ENV.loginTimeoutMs });
  await ctx.storageState({ path: STORAGE_STATE, indexedDB: true });
  await ctx.close();
});

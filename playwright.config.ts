import { defineConfig, devices } from '@playwright/test';
import * as dotenv from 'dotenv';

dotenv.config();

export const STORAGE_STATE = '.auth/user.json';
const BASE_URL = process.env.BASE_URL || 'https://d2u592m1nghqut.cloudfront.net';

export default defineConfig({
  testDir: './tests',
  outputDir: 'test-results',
  // One shared test account: run in order, one browser at a time.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
    ['junit', { outputFile: 'results/junit.xml' }],
    ['./src/reporters/csv-reporter.ts', { outputFile: 'results/results.csv' }],
  ],
  use: {
    baseURL: BASE_URL,
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    timezoneId: 'Asia/Kolkata', // the tester's clock; merchant time zones come from src/data/merchants.ts
    locale: 'en-US',
  },
  projects: [
    {
      // Signs in once (you type the phone number and SMS code) and saves the session.
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
      timeout: 15 * 60_000,
      use: { ...devices['Desktop Chrome'], headless: false },
    },
    {
      name: 'chromium',
      testIgnore: /auth\.setup\.ts/,
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 }, storageState: STORAGE_STATE },
    },
  ],
});

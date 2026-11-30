# Slice360 – Playwright regression suite

End-to-end checks for the **Slice OS merchant app** (Slice360), written in Playwright + TypeScript.

The suite has 187 test cases, the same catalogue as the 21/23-Nov automation runs. They're grouped like this:

- **Core (84):** 76 checks on one merchant plus 8 non-functional checks.
- **Per merchant (103):** these run on every merchant in `MERCHANTS`, so with 3 merchants Playwright runs 393 tests.

All tests are **read-only**. `Slice.tap()` refuses to press Export, Sync, Sign out, Connect/Disconnect, Invite, Mark all read, settings toggles, Capital offers and similar buttons. Any non-GET request the app makes during a test is attached to the report as evidence.

## Setup (once)

```bash
npm install
npx playwright install chromium
copy .env.example .env        # Windows  (macOS/Linux: cp .env.example .env)
```

Edit `.env` if you need to: the app URL, your first name, and the merchants to test. You can also add each merchant's time zone and city in `src/data/merchants.ts`.

## Sign in

Sign-in uses a phone number and an SMS code, so you do it by hand once:

```bash
npm run auth
```

A Chrome window opens. Sign in, and the session is saved to `.auth/user.json`. Later runs reuse it and only ask you again when it expires.

## Run

| Command | What it runs |
|---|---|
| `npm test` | everything (headless) |
| `npm run test:headed` | everything, with the browser visible |
| `npm run test:smoke` | quick smoke set (`@smoke`) |
| `npm run test:core` | the 84 core checks |
| `npm run test:merchants` | the 103 per-merchant checks on every merchant |
| `npx playwright test --grep "DEP-03"` | a single test case |
| `npx playwright test --grep @pos` | one module (`@home @slice-ai @deposits @pos @voice @settings @support @website @capital @notifications @non-functional`) |
| `npm run report` | open the HTML report |

## Results

- **`results/results.csv`** has one row per test, with the Test case ID, merchant, scenario, a result (Pass / Fail / Not run / Manual check) and notes. You can paste it straight into the QA tracker.
- **`playwright-report/`** is the HTML report. Failed tests include a screenshot, a video and a trace.
- **`results/junit.xml`** is for CI.

A **Fail** means the app doesn't do what the test case expects, so it's normally an open bug. **Not run** means the check was skipped on purpose and the reason is in the notes. Typical reasons: the merchant has no data for it, or the check would change data (the Capital offer). **Manual check** means a person has to do it, for example comparing with the merchant's website.

## Layout

```
playwright.config.ts        projects: setup (manual sign-in) → chromium
src/slice.ts                page object: navigation, merchant switch, Slice AI chat, read-only guard
src/screens.ts              readers for Deposits / POS / Voice figures
src/utils.ts                money / % / date-range helpers (merchant time zone)
src/data/merchants.ts       merchants and their time zones
src/reporters/csv-reporter.ts
tests/auth.setup.ts         sign in once, save session
tests/core/*.spec.ts        HOME, Slice AI, MOD, VA, CRIT, NF, SES checks (primary merchant)
tests/merchant/*.spec.ts    HOME-4x, DEP, POS, SET, SUP, WEB, CAP, NOT, VOX, AI (every merchant)
```

## Notes

- Tests run one at a time (`workers: 1`) because they share one test account.
- Figures are compared on screen, e.g. Deposits total = sum of rows, POS card + cash + other = paid orders. Nothing is hard-coded per merchant, so the suite works on any merchant you add.
- Voice-call behaviour (TC-188 – TC-213), SMS go-live and the Clover / Valor / Salesforce data-sync checks are **not** in this suite. They need real phone calls or access to the source systems.

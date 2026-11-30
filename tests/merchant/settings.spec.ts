import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { posFigures } from '../../src/screens';
import { int } from '../../src/utils';
import type { Slice } from '../../src/slice';

const ROLE = /(Owner|Admin|Staff|Accountant|Website [Dd]eveloper|Manager)/;

async function profileValues(slice: Slice) {
  await slice.openSettings('Business profile');
  return slice.page.locator('textarea, input').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value.trim()));
}

/** Member buttons on Team & permissions */
async function members(slice: Slice) {
  await slice.openSettings('Team & permissions');
  return (await slice.page.getByRole('button').allInnerTexts())
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => ROLE.test(s) && /\+?\d{6,}|@/.test(s));
}

for (const m of ENV.merchants) {
  test.describe(`@ ${m.name}`, { tag: ['@merchant', '@settings'] }, () => {
    test.beforeEach(async ({ slice }) => {
      await slice.switchMerchant(m.name);
    });

    test('SET-01 Profile card shows user, role and current merchant', async ({ slice }) => {
      await slice.openSettings();
      const t = await slice.text();
      expect(t).toMatch(new RegExp(ENV.userFirstName + '[^\\n]*\\n' + ROLE.source + ' · '));
      expect(t).toContain(' · ' + m.name);
    });

    test('SET-02 Business profile matches the merchant', async ({ slice }) => {
      const v = await profileValues(slice);
      note(v.filter(Boolean).join(' · '));
      expect(v).toContain(m.name);
      expect(v.some((x) => /^\+1[\s(]*\d{3}/.test(x) || /^\(\d{3}\) \d{3}-\d{4}$/.test(x)), 'phone in +1 format').toBe(true);
      expect(v.some((x) => /^\d+ \S+/.test(x)), 'address present').toBe(true);
    });

    test('SET-03 Team count matches the list', async ({ slice }) => {
      await slice.openSettings();
      const badge = int(((await slice.text()).match(/Team & permissions\n(\d+)/) || [])[1]);
      const list = await members(slice);
      note(`Badge ${badge}, ${list.length} members listed`);
      expect(list.length).toBe(badge);
    });

    test('SET-04 Team members show role, access and status', async ({ slice }) => {
      const list = await members(slice);
      test.skip(!list.length, 'No team members');
      const incomplete = list.filter((s) => !(ROLE.test(s) && /All modules|modules?|Support|Deposits|POS|Voice|Website|Capital/i.test(s) && /Joined|Invited|You|Pending|Active/i.test(s)));
      note(incomplete.slice(0, 3).join(' | ') || `${list.length} members complete`);
      expect(incomplete).toEqual([]);
    });

    test('SET-05 Invite team member available', async ({ slice }) => {
      await slice.openSettings('Team & permissions');
      await expect(slice.page.getByRole('button', { name: 'Invite team member' })).toBeVisible(); // not pressed
    });

    test('SET-06 POS integration details shown', async ({ slice }) => {
      await slice.openSettings('Integrations');
      const t = await slice.text();
      const card = (t.match(/CONNECTED\n([\s\S]{0,300}?)Last synced[^\n]*/) || [''])[0];
      test.skip(!card, 'No connected integration');
      note(card.replace(/\n+/g, ' · '));
      expect(card).toMatch(/MID \d+/);
      expect(card).toMatch(/\d+ items/);
      expect(card).toMatch(/\d+ staff/);
      expect(card).toMatch(/[\d,]+ sales/);
      expect(card).toMatch(/Last synced/);
    });

    test('SET-08 Sync time is shown consistently', async ({ slice }) => {
      await slice.openSettings('Integrations');
      const last = ((await slice.text()).match(/Last synced ([^\n]+)/) || [])[1];
      test.skip(!last, 'No "Last synced" time');
      await slice.openTile('POS Analytics');
      const pos = ((await slice.text()).match(/Synced ([^\n]+)/) || [])[1];
      note(`Integrations "Last synced ${last}" vs POS "Synced ${pos}"`);
      expect(last, 'time should carry a time-zone label').toMatch(/\b(E[SD]T|C[SD]T|M[SD]T|P[SD]T|AST|GMT|UTC|ET|PT|CT)\b/);
      const absolute = Date.parse(last.replace(',', ''));
      const rel = pos?.match(/(\d+)\s*(m|h|d)\w* ago/);
      if (!Number.isNaN(absolute) && rel) {
        const relMs = +rel[1] * { m: 60_000, h: 3_600_000, d: 86_400_000 }[rel[2] as 'm' | 'h' | 'd'];
        expect(Math.abs(Date.now() - relMs - absolute)).toBeLessThan(5 * 60_000);
      }
    });

    test('SET-09 Billing & plan explains how billing works', async ({ slice }) => {
      await slice.openSettings();
      expect(await slice.text()).toMatch(/Billing & plan\n[^\n]*(Slice rep|invoice|plan)/i);
    });

    test('SET-10 Appearance options', async ({ slice, page }) => {
      await slice.openSettings('Appearance');
      const radios = page.getByRole('radio');
      if (await radios.count()) {
        await expect(radios).toHaveCount(3);
        expect(await page.locator('[role=radio][aria-checked="true"]').count()).toBe(1);
      }
      for (const o of ['System', 'Light', 'Dark']) await expect(page.getByRole(await radios.count() ? 'radio' : 'button', { name: o })).toBeVisible();
    });

    test('SET-11 Language & sound options', async ({ slice }) => {
      await slice.openSettings('Language & sound');
      const t = await slice.text();
      for (const s of ['English', 'Español']) expect(t).toContain(s);
      expect(t).toMatch(/Sound (on|off)/);
      expect(t).toMatch(/Haptics (on|off)/);
    });

    test('SET-12 Notification preferences', async ({ slice, page }) => {
      await slice.openSettings('Notifications');
      const switches = page.getByRole('switch');
      await expect(switches).toHaveCount(5);
      const t = await slice.text();
      for (const s of ['Push on this device', 'Failed payments', 'Weekly digest', 'Voice agent needs you', 'Team sign-ins']) {
        expect(t).toMatch(new RegExp(s + '\\n[^\\n]{5,}'));
      }
    });

    test('SET-13 Security shows active sessions', async ({ slice, page }) => {
      await slice.openSettings('Security');
      const t = await slice.text();
      const n = t.match(/(\d+) active devices?/);
      note(n?.[0] ?? 'no count');
      expect(n).not.toBeNull();
      await page.getByRole('button', { name: /Active sessions|View/ }).first().click(); // opens the list (read only)
      await slice.wait(2500);
      expect(await slice.text()).not.toBe(t);
    });

    test('SET-14 Help & support opens Support', async ({ slice, page }) => {
      await slice.openSettings();
      await page.getByRole('button', { name: /^Help & support/ }).click();
      await expect(page).toHaveURL(/\/app\/support$/);
    });

    test('SET-15 Tour, Sign out and version shown', async ({ slice, page }) => {
      await slice.openSettings();
      await expect(page.getByRole('button', { name: 'Replay the guided tour' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible(); // never pressed
      await expect(page.getByText(/Slice OS · v[\d.]+/)).toBeVisible();
    });

    test('SET-16 Other integrations offer Connect', async ({ slice }) => {
      await slice.openSettings('Integrations');
      const t = await slice.text();
      const notConnected = (t.match(/NOT CONNECTED[\s\S]*?(?=\nCONNECTED|$)/) || [''])[0];
      test.skip(!notConnected, 'Every integration is connected');
      note(notConnected.replace(/\n+/g, ' · ').slice(0, 200));
      expect(notConnected).toMatch(/Connect \w+/);
    });

    test('SET-17 Business email is on file', async ({ slice }) => {
      const v = await profileValues(slice);
      note(`Email field: "${v.find((x) => x.includes('@')) ?? ''}"`);
      expect(v.some((x) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(x) && !/example\.com$/i.test(x))).toBe(true);
    });

    test('SET-18 Integrations badge count', async ({ slice }) => {
      await slice.openSettings();
      const badge = int(((await slice.text()).match(/Integrations\n(\d+)/) || [])[1]);
      await slice.openSettings('Integrations');
      const t = await slice.text();
      const connected = (t.match(/MID \d+/g) || []).length;
      note(`Badge ${badge}, ${connected} connected account(s)`);
      expect(badge).toBe(connected);
    });

    test('SET-19 POS sales count matches POS Analytics', { tag: '@data' }, async ({ slice }) => {
      await slice.openSettings('Integrations');
      const sales = int(((await slice.text()).match(/([\d,]+) sales/) || [])[1]);
      test.skip(Number.isNaN(sales), 'No sales count on the integration');
      await slice.openTile('POS Analytics');
      await slice.choosePreset('This year');
      const f = await posFigures(slice);
      note(`Integration ${sales} sales vs POS This year ${f.paidOrders} paid orders`);
      expect(sales).toBe(f.paidOrders);
    });
  });
}

import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { TILES, Tile } from '../../src/slice';
import { partOfDay, zonedNow } from '../../src/utils';

const P = ENV.primary;

test.describe('Home – core checks', { tag: ['@core', '@home'] }, () => {
  test.beforeEach(async ({ slice }) => {
    await slice.switchMerchant(P.name);
  });

  test('HOME-01 Home loads after sign-in', { tag: '@smoke' }, async ({ slice, page }) => {
    await expect(slice.bell()).toBeVisible();
    await expect(slice.settingsBtn()).toBeVisible();
    await expect(slice.menuBtn()).toBeVisible();
    await expect(slice.askAnything()).toBeVisible();
    await expect(page.getByText(/Good (morning|afternoon|evening), /).first()).toBeVisible();
    for (const tile of Object.keys(TILES)) await expect(page.getByRole('button', { name: tile, exact: true })).toBeVisible();
    for (const chip of ["How's my website?", 'Any calls I should see?', "How's business?"]) {
      await expect(page.getByRole('button', { name: chip, exact: true })).toBeVisible();
    }
  });

  test('HOME-02 Greeting matches local time and user name', async ({ page }) => {
    const greeting = (await page.getByText(/Good (morning|afternoon|evening), /).first().innerText()).trim();
    const hour = zonedNow(P.timeZone).hour;
    note(`"${greeting}" at ${hour}:00 merchant time (${P.timeZone})`);
    expect(greeting, 'greeting should follow the merchant’s local time').toContain(`Good ${partOfDay(hour)}`);
    expect(greeting).toContain(ENV.userFirstName);
  });

  test('HOME-03 Merchant name and location', async ({ slice }) => {
    expect(await slice.currentMerchant()).toBe(P.name);
    const t = await slice.text();
    const cityLine = (t.split('\n').map((l) => l.trim()).filter(Boolean)[2] || '').trim();
    note(`Header: ${P.name} · ${cityLine}`);
    if (P.city) expect(t).toContain(P.city);
    else expect(cityLine).toMatch(/^[A-Z .'-]+, [A-Z]{2}$/);
  });

  test('HOME-04 Switch merchant from the header', async ({ slice }) => {
    await slice.switchMerchant(ENV.second.name);
    expect(await slice.currentMerchant()).toBe(ENV.second.name);
    await slice.openTile('Deposits');
    const t2 = await slice.text();
    await slice.switchMerchant(P.name);
    await slice.openTile('Deposits');
    const t1 = await slice.text();
    expect(t1, 'Deposits should change with the merchant').not.toBe(t2);
  });

  test("HOME-05 Merchant list shows only the user's merchants", async ({ slice, page }) => {
    const names = await slice.merchantList();
    note(`${names.length} merchants: ${names.join(', ')}`);
    expect(names).toContain(P.name);
    expect(names).toContain(ENV.second.name);
    await slice.merchantBtn().click();
    const selected = page.getByRole('listbox', { name: 'Switch merchant' }).locator('[role=option][aria-selected="true"]');
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveText(P.name);
    await slice.merchantBtn().click();
  });

  test('HOME-06 Notifications bell', async ({ slice }) => {
    const dlg = await slice.openNotifications();
    await expect(dlg).toContainText(/\d+ unread|No notifications|You're all caught up/i);
    await expect(dlg.getByRole('button', { name: 'Mark all read' })).toBeVisible(); // shown, not pressed
  });

  test('HOME-07 Settings gear', async ({ slice, page }) => {
    await slice.openSettings();
    const t = await slice.text();
    const items = ['Business profile', 'Team & permissions', 'Integrations', 'Billing & plan', 'Appearance', 'Language & sound',
      'Notifications', 'Security', 'Help & support', 'Replay the guided tour', 'Sign out'];
    const missing = items.filter((i) => !t.includes(i));
    expect(missing, 'missing Settings items').toEqual([]);
    await expect(page.getByText(/Slice OS · v[\d.]+/)).toBeVisible();
  });

  const tiles: [string, Tile][] = [
    ['HOME-08', 'Support'], ['HOME-09', 'Deposits'], ['HOME-10', 'POS Analytics'],
    ['HOME-11', 'Voice Assistant'], ['HOME-12', 'Website'], ['HOME-13', 'Capital'],
  ];
  for (const [id, tile] of tiles) {
    test(`${id} Tile: ${tile}`, { tag: '@smoke' }, async ({ slice, page }) => {
      await slice.openTile(tile);
      await expect(page).toHaveURL(new RegExp(TILES[tile] + '$'));
    });
  }

  test('HOME-24 Grid (apps) button', async ({ slice }) => {
    const dlg = await slice.openGrid();
    await expect(dlg).toContainText('JUMP TO');
    for (const tile of Object.keys(TILES)) await expect(dlg.getByRole('button', { name: new RegExp('^' + tile) })).toBeVisible();
  });

  test('HOME-30 Ask bar rotating examples', async ({ slice }) => {
    const seen = new Set<string>();
    for (let i = 0; i < 9; i++) {
      seen.add((await slice.askAnything().innerText()).trim());
      await slice.wait(900);
    }
    note(`${seen.size} different Ask bar texts in 8 s: ${[...seen].join(' / ')}`);
    expect(seen.size).toBeGreaterThan(1);
  });

  test('MOD-14 Back navigation from modules', async ({ slice, page }) => {
    for (const tile of ['Deposits', 'POS Analytics', 'Voice Assistant'] as Tile[]) {
      await slice.openTile(tile);
      await slice.backToHome();
      await expect(page).toHaveURL(/\/app\/home$/);
      expect(await slice.currentMerchant()).toBe(P.name);
    }
  });
});

import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { TILES, Tile } from '../../src/slice';
import { depositRows } from '../../src/screens';
import { money } from '../../src/utils';

for (const m of ENV.merchants) {
  test.describe(`@ ${m.name}`, { tag: ['@merchant', '@home'] }, () => {
    test.beforeEach(async ({ slice }) => {
      await slice.switchMerchant(m.name);
    });

    test('HOME-40 Quick-jump sheet lists every module with a live status', async ({ slice }) => {
      const txt = await (await slice.openGrid()).innerText();
      const lines = txt.split('\n').map((l) => l.trim()).filter(Boolean);
      const withoutStatus = (Object.keys(TILES) as Tile[]).filter((t) => {
        const i = lines.indexOf(t);
        return i < 0 || !lines[i + 1] || (Object.keys(TILES) as string[]).includes(lines[i + 1]);
      });
      note('Sheet: ' + txt.replace(/\n+/g, ' · '));
      expect(withoutStatus, 'modules with no status line').toEqual([]);
    });

    test('HOME-41 Quick-jump Deposits status matches the latest deposit', { tag: '@data' }, async ({ slice }) => {
      const status = await slice.gridStatus('Deposits');
      test.skip(!/\$/.test(status), `Deposits line has no amount ("${status}")`);
      await slice.openTile('Deposits');
      await slice.choosePreset('This month');
      let rows = await depositRows(slice);
      if (!rows.length) {
        await slice.choosePreset('Last month');
        rows = await depositRows(slice);
      }
      test.skip(!rows.length, 'No deposits this or last month');
      note(`Grid: "${status}"; latest deposit ${rows[0].date} $${rows[0].amount.toFixed(2)}`);
      expect(Math.abs(money(status) - rows[0].amount)).toBeLessThan(0.01);
      expect(status).toContain(rows[0].date.split(' ')[1]);
    });

    test('HOME-43 Header avatar initials match the merchant', { tag: '@ui' }, async ({ slice }) => {
      const first = (await slice.text()).split('\n').map((l) => l.trim()).filter(Boolean)[0];
      const words = m.name.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
      const expected = (words[0][0] + (words[1]?.[0] ?? '')).toUpperCase();
      note(`Avatar "${first}" for "${m.name}"`);
      expect(first).toBe(expected);
    });

    test('HOME-44 Each quick-jump item opens its module', async ({ slice, page }) => {
      const wrong: string[] = [];
      for (const [tile, route] of Object.entries(TILES)) {
        const dlg = await slice.openGrid();
        await dlg.getByRole('button', { name: new RegExp('^' + tile) }).click();
        await page.waitForTimeout(2500);
        if (!new URL(page.url()).pathname.endsWith(route)) wrong.push(`${tile} → ${new URL(page.url()).pathname}`);
      }
      expect(wrong).toEqual([]);
    });
  });
}

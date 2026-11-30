import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { posFigures } from '../../src/screens';
import { fmt, money, parseRange, presetRange, sameDay, section, sum, zonedNow } from '../../src/utils';
import type { Slice } from '../../src/slice';

const PRESETS = ['Today', 'This week', 'This month', 'Last week', 'Last month', 'Last 3 months', 'This year'];
const MAIN_PRESETS = ['This week', 'This month', 'Last month', 'This year'];

/** Bars from the first day with sales up to today (inclusive). */
async function barsSinceFirstSale(slice: Slice) {
  const bars = await slice.bars();
  const first = bars.findIndex((b) => b.amount > 0);
  return first < 0 ? [] : bars.slice(first);
}

/** Opens a "Details" tab (Items / Team / Customers) if this POS has it. */
async function detailsTab(slice: Slice, name: string) {
  const b = slice.page.getByRole('button', { name, exact: true });
  if (!(await b.count())) return null;
  await b.last().click();
  await slice.wait(2500);
  const t = await slice.text();
  return section(t, 'Details', 4000);
}

for (const m of ENV.merchants) {
  test.describe(`@ ${m.name}`, { tag: ['@merchant', '@pos'] }, () => {
    test.beforeEach(async ({ slice }) => {
      await slice.switchMerchant(m.name);
      await slice.openTile('POS Analytics');
    });

    test('POS-01 All 7 date presets switch the period', async ({ slice }) => {
      const seen: Record<string, string> = {};
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const f = await posFigures(slice);
        seen[p] = `${await slice.headerRange()} $${f.net}`;
      }
      note(Object.entries(seen).map(([k, v]) => `${k}: ${v}`).join(' | '));
      expect(new Set(Object.values(seen).map((v) => v.split(' $')[0])).size).toBeGreaterThanOrEqual(6);
    });

    test('POS-02 Preset date ranges are correct for today', { tag: '@boundary' }, async ({ slice }) => {
      const n = zonedNow(m.timeZone);
      const today = new Date(Date.UTC(n.y, n.m, n.d));
      const wrong: string[] = [];
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const exp = presetRange(p, m.timeZone)!;
        const got = parseRange(await slice.headerRange());
        if (!(got && sameDay(got.from, exp.from) && (sameDay(got.to, exp.to) || sameDay(got.to, today))))
          wrong.push(`${p}: "${await slice.headerRange()}" (expected ${fmt(exp.from)} – ${fmt(exp.to)})`);
      }
      note(wrong.join(' | ') || 'All presets correct');
      expect(wrong).toEqual([]);
    });

    test('POS-03 Day / Week / Month chart toggle', async ({ slice }) => {
      await slice.choosePreset('This month');
      const out: Record<string, string> = {};
      for (const g of ['Day', 'Week', 'Month']) {
        await slice.tap(g);
        await slice.wait(2000);
        const t = await slice.text();
        out[g] = `${(t.match(/\n((Daily|Weekly|Monthly) net sales)\n/) || ['', '?'])[1]} / ${await slice.page.locator('[aria-label*=": $"]').count()} bars`;
      }
      note(Object.entries(out).map(([k, v]) => `${k}: ${v}`).join(' | '));
      expect(new Set(Object.values(out)).size).toBe(3);
    });

    test("POS-04 Tapping a bar shows that day's sales", async ({ slice, page }) => {
      const bar = (await slice.bars()).find((b) => b.amount > 0);
      test.skip(!bar, 'No sales in this period');
      await page.getByRole('button', { name: bar!.name, exact: true }).click();
      await slice.wait(1200);
      const t = await slice.text();
      expect(t).toMatch(new RegExp(`${bar!.label}\\n\\$[\\d,.]+\\n[\\d.]+× your daily average`));
    });

    test('POS-05 Previous / Next bar arrows', async ({ slice, page }) => {
      const bars = await slice.bars();
      const i = bars.findIndex((b, k) => b.amount > 0 && k < bars.length - 1);
      test.skip(i < 0, 'No suitable bar');
      await page.getByRole('button', { name: bars[i].name, exact: true }).click();
      await page.getByRole('button', { name: 'Next bar' }).click();
      await slice.wait(800);
      expect(await slice.text()).toContain(bars[i + 1].label);
      await page.getByRole('button', { name: 'Previous bar' }).click();
      await slice.wait(800);
      expect(await slice.text()).toContain(bars[i].label + '\n');
    });

    test('POS-06 Daily average is calculated correctly', { tag: '@data' }, async ({ slice }) => {
      await slice.choosePreset('This month');
      const f = await posFigures(slice);
      const span = (await barsSinceFirstSale(slice)).length;
      test.skip(!span, 'No sales this month');
      const inclToday = f.net / span;
      const exclToday = span > 1 ? f.net / (span - 1) : inclToday;
      note(`Daily average $${f.dailyAverage}; net $${f.net} ÷ ${span} days = $${inclToday.toFixed(2)} (÷${span - 1} = $${exclToday.toFixed(2)})`);
      expect(Math.min(Math.abs(f.dailyAverage - inclToday), Math.abs(f.dailyAverage - exclToday))).toBeLessThan(0.02);
    });

    test('POS-07 Best day matches the tallest bar', { tag: '@data' }, async ({ slice }) => {
      await slice.choosePreset('This month');
      const f = await posFigures(slice);
      test.skip(!f.best, 'No "Your best day" card');
      const top = (await slice.bars()).reduce((a, b) => (b.amount > a.amount ? b : a));
      note(`Best day ${f.best!.label} $${f.best!.amount} (${f.best!.times}×); tallest bar ${top.label} $${top.amount}`);
      expect(f.best!.amount).toBeCloseTo(top.amount, 2);
      expect(Math.abs(f.best!.times - f.best!.amount / f.dailyAverage)).toBeLessThanOrEqual(0.1);
    });

    test('POS-08 Paid-order breakdown adds up', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of MAIN_PRESETS) {
        await slice.choosePreset(p);
        const f = await posFigures(slice);
        if (f.card + f.cash + f.other !== f.paidOrders) wrong.push(`${p}: ${f.card}+${f.cash}+${f.other} ≠ ${f.paidOrders}`);
      }
      expect(wrong).toEqual([]);
    });

    test('POS-09 Void % is calculated correctly', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of MAIN_PRESETS) {
        await slice.choosePreset(p);
        const f = await posFigures(slice);
        if (!f.paidOrders) continue;
        const exp = (f.voids / f.paidOrders) * 100;
        if (Math.abs(exp - f.voidPct) > 0.1) wrong.push(`${p}: ${f.voids}/${f.paidOrders} = ${exp.toFixed(1)}% but shows ${f.voidPct}%`);
      }
      note(wrong.join(' | ') || 'Correct');
      expect(wrong).toEqual([]);
    });

    test('POS-10 Refund % is calculated correctly', { tag: '@data' }, async ({ slice }) => {
      const f0 = await posFigures(slice);
      test.skip(f0.refundBase === 'sales', 'Refund % is a share of sales and the refund amount is not shown – cannot recompute');
      const wrong: string[] = [];
      for (const p of MAIN_PRESETS) {
        await slice.choosePreset(p);
        const f = await posFigures(slice);
        if (!f.paidOrders) continue;
        const exp = (f.refunds / f.paidOrders) * 100;
        if (Math.abs(exp - f.refundPct) > 0.1) wrong.push(`${p}: ${exp.toFixed(1)}% vs ${f.refundPct}%`);
      }
      expect(wrong).toEqual([]);
    });

    test('POS-11 Item categories add up to net sales', { tag: '@data' }, async ({ slice }) => {
      const items = await detailsTab(slice, 'Items');
      test.skip(!items || /No item data/i.test(items), 'No item data for this POS / period');
      const amounts = [...items!.matchAll(/\n(\$[\d,]+(?:\.\d{2})?)\n/g)].map((x) => money(x[1]));
      const f = await posFigures(slice);
      note(`Categories sum $${sum(amounts).toFixed(2)} vs net $${f.net}`);
      expect(Math.abs(sum(amounts) - f.net)).toBeLessThanOrEqual(Math.max(1, amounts.length));
    });

    test('POS-12 Top seller is the largest category', { tag: '@data' }, async ({ slice }) => {
      const t = await slice.text();
      const ts = t.match(/Your top seller\s*\n+([^\n·]+)·\s*(\$[\d,.k]+)/);
      const items = await detailsTab(slice, 'Items');
      test.skip(!ts || !items || /No item data/i.test(items), 'No top seller / item data');
      const firstCat = (items!.match(/\n([A-Za-z][^\n$]+)\n\$[\d,]/) || [])[1]?.trim();
      note(`Top seller "${ts![1].trim()}", first category "${firstCat}"`);
      expect(firstCat).toBe(ts![1].trim());
    });

    test('POS-13 Team sales add up to net sales', { tag: '@data' }, async ({ slice }) => {
      const team = await detailsTab(slice, 'Team');
      test.skip(!team, 'No Team tab for this POS');
      const amounts = [...team!.matchAll(/\n(\$[\d,]+\.\d{2})\n/g)].map((x) => money(x[1]));
      const f = await posFigures(slice);
      note(`Team sum $${sum(amounts).toFixed(2)} vs net $${f.net}`);
      expect(Math.abs(sum(amounts) - f.net)).toBeLessThan(1);
    });

    test('POS-14 Team averages and void % are correct', { tag: '@data' }, async ({ slice }) => {
      const team = await detailsTab(slice, 'Team');
      test.skip(!team, 'No Team tab for this POS');
      const rows = [...team!.matchAll(/(\$[\d,]+\.\d{2})[^\n]*\n[^\n]*?(\d+) tickets?[^\n]*?avg (\$[\d,]+\.\d{2})/g)];
      test.skip(!rows.length, 'Team rows not in the expected format – check by hand');
      for (const r of rows) expect(Math.abs(money(r[1]) / +r[2] - money(r[3]))).toBeLessThan(0.02);
    });

    test('POS-15 Customer repeat rate is correct', { tag: '@data' }, async ({ slice }) => {
      const cust = await detailsTab(slice, 'Customers');
      test.skip(!cust, 'No Customers tab for this POS');
      const rate = cust!.match(/([\d.]+)% (?:repeat|come back)/i);
      const repeat = cust!.match(/(\d+) (?:repeat|returning) customers?/i);
      const identified = cust!.match(/(\d+) (?:identified|known) customers?/i);
      test.skip(!rate || !repeat || !identified, 'Repeat-rate figures not shown');
      expect(Math.abs((+repeat![1] / +identified![1]) * 100 - +rate![1])).toBeLessThanOrEqual(0.5);
    });

    test('POS-16 Customers sorted by net sales', { tag: '@data' }, async ({ slice }) => {
      const cust = await detailsTab(slice, 'Customers');
      test.skip(!cust, 'No Customers tab for this POS');
      const amounts = [...cust!.matchAll(/\n(\$[\d,]+\.\d{2})\n/g)].map((x) => money(x[1]));
      expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    });

    test('POS-17 "Days with no sales" matches the chart', { tag: '@data' }, async ({ slice }) => {
      await slice.choosePreset('This month');
      const f = await posFigures(slice);
      test.skip(!f.noSales, 'Stat not shown');
      const bars = (await barsSinceFirstSale(slice)).filter((b) => !/Today/.test(b.name));
      const empty = bars.filter((b) => b.amount === 0).length;
      note(`"${f.noSales!.empty} of ${f.noSales!.of} days" vs ${empty} empty bars of ${bars.length}`);
      expect(f.noSales!.empty).toBe(empty);
    });

    test('POS-18 Sync status shown', async ({ slice }) => {
      const t = await slice.text();
      expect(t).toMatch(/Synced (at|[^\n]*ago)/);
      expect(t).toMatch(/LAST SYNCED/);
      await expect(slice.page.getByRole('button', { name: /^Sync( now)?$/ }).first()).toBeVisible(); // not pressed
    });

    test('POS-20 "About N a day" order rate is correct', { tag: '@data' }, async ({ slice }) => {
      await slice.choosePreset('This month');
      const f = await posFigures(slice);
      const span = (await barsSinceFirstSale(slice)).length;
      test.skip(!span || Number.isNaN(f.perDay), 'No order rate shown');
      const exp = [Math.round(f.paidOrders / span), Math.round(f.paidOrders / Math.max(1, span - 1))];
      note(`"about ${f.perDay} a day"; ${f.paidOrders} orders ÷ ${span} days = ${exp[0]} (÷${span - 1} = ${exp[1]})`);
      expect(exp).toContain(f.perDay);
    });

    test('POS-22 Collected amount is consistent', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const f = await posFigures(slice);
        if (!Number.isNaN(f.headerCollected) && Math.abs(f.headerCollected - f.collectedKey) >= 0.01)
          wrong.push(`${p}: header $${f.headerCollected} vs Key numbers $${f.collectedKey}`);
      }
      expect(wrong).toEqual([]);
    });

    test('POS-23 Category drill-down adds up', { tag: '@data' }, async ({ slice, page }) => {
      const items = await detailsTab(slice, 'Items');
      test.skip(!items || /No item data/i.test(items), 'No item data for this POS / period');
      const cat = page.locator('section, div').filter({ hasText: /^Details/ }).getByRole('button').filter({ hasText: /\$/ }).first();
      test.skip(!(await cat.count()), 'No category to open');
      const catText = await cat.innerText();
      const catAmount = money((catText.match(/\$[\d,.k]+/) || [''])[0]);
      await cat.click();
      await slice.wait(2000);
      const detail = await slice.text();
      const itemAmounts = [...section(detail, catText.split('\n')[0], 3000).matchAll(/\n(\$[\d,]+\.\d{2})\n/g)].map((x) => money(x[1]));
      note(`Category ${catText.split('\n')[0]} $${catAmount}; items sum $${sum(itemAmounts).toFixed(2)}`);
      expect(Math.abs(sum(itemAmounts.slice(1)) - catAmount)).toBeLessThanOrEqual(Math.max(1, catAmount * 0.01));
    });
  });
}

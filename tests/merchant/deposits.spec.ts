import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { depositCountLine, depositRows, totalDeposited } from '../../src/screens';
import { days, fmt, money, parseRange, pct, presetRange, sameDay, sum, zonedNow } from '../../src/utils';
import type { Slice } from '../../src/slice';

const PRESETS = ['Today', 'This week', 'This month', 'Last week', 'Last month', 'Last 3 months', 'This year'];

/** Opens the custom-range panel; returns its date inputs or null when the picker can't be driven. */
async function openCustomRange(slice: Slice) {
  await slice.page.getByRole('button', { name: /Change range|More ranges/ }).first().click();
  await slice.page.getByRole('button', { name: /^Custom range/ }).last().click();
  await slice.wait(1200);
  const inputs = slice.page.locator('input[type=date]');
  return (await inputs.count()) >= 2 ? inputs : null;
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

for (const m of ENV.merchants) {
  test.describe(`@ ${m.name}`, { tag: ['@merchant', '@deposits'] }, () => {
    test.beforeEach(async ({ slice }) => {
      await slice.switchMerchant(m.name);
      await slice.openTile('Deposits');
    });

    test('DEP-01 All 7 date presets switch the period', async ({ slice }) => {
      const seen: Record<string, string> = {};
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        seen[p] = `${await slice.headerRange()} ${(await totalDeposited(slice)).toFixed(2)}`;
      }
      note(Object.entries(seen).map(([k, v]) => `${k}: ${v}`).join(' | '));
      expect(Object.values(seen).every((v) => /[A-Z][a-z]{2} \d/.test(v))).toBe(true);
      expect(new Set(Object.values(seen).map((v) => v.split(' $')[0].split(' ').slice(0, 4).join(' '))).size).toBeGreaterThanOrEqual(6);
    });

    test('DEP-02 Preset date ranges are correct for today', { tag: '@boundary' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const t = await slice.text();
        const fallback = t.match(/— showing (Last week|Last month|This month|This week)/);
        const exp = presetRange(fallback ? fallback[1] : p, m.timeZone)!;
        const got = parseRange(await slice.headerRange());
        const n = zonedNow(m.timeZone);
        const today = new Date(Date.UTC(n.y, n.m, n.d));
        const ok = got && sameDay(got.from, exp.from) && (sameDay(got.to, exp.to) || sameDay(got.to, today));
        if (!ok) wrong.push(`${p}: shows "${await slice.headerRange()}", expected ${fmt(exp.from)} – ${fmt(exp.to)}`);
      }
      note(wrong.join(' | ') || 'All presets match the calendar');
      expect(wrong).toEqual([]);
    });

    test('DEP-03 Total deposited equals the listed deposits', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const listed = sum((await depositRows(slice)).map((r) => r.amount));
        const total = await totalDeposited(slice);
        if (Math.abs(listed - total) >= 0.01) wrong.push(`${p}: list $${listed.toFixed(2)} vs total $${total.toFixed(2)}`);
      }
      note(wrong.join(' | ') || 'Totals match');
      expect(wrong).toEqual([]);
    });

    test('DEP-04 Deposit count matches the rows listed', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const c = await depositCountLine(slice);
        const rows = (await depositRows(slice)).length;
        if (c && c.count !== rows) wrong.push(`${p}: "${c.count} deposits" vs ${rows} rows`);
      }
      expect(wrong).toEqual([]);
    });

    test('DEP-05 List date range matches the header range', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of PRESETS) {
        await slice.choosePreset(p);
        const c = await depositCountLine(slice);
        const h = await slice.headerRange();
        if (c && h && c.range !== h) wrong.push(`${p}: header "${h}" vs list "${c.range}"`);
      }
      note(wrong.join(' | ') || 'Same period in both places');
      expect(wrong).toEqual([]);
    });

    test('DEP-06 Custom range applies the chosen dates', async ({ slice, page }) => {
      const inputs = await openCustomRange(slice);
      test.skip(!inputs, 'Custom range uses a calendar widget without date inputs – check by hand');
      const n = zonedNow(m.timeZone);
      const from = new Date(Date.UTC(n.y, n.m, n.d - 21));
      const to = new Date(Date.UTC(n.y, n.m, n.d - 17));
      await inputs!.nth(0).fill(iso(from));
      await inputs!.nth(1).fill(iso(to));
      await page.getByRole('button', { name: /Show these dates|Apply|Show/ }).last().click();
      await slice.wait(3500);
      const got = parseRange(await slice.headerRange());
      note(`Asked ${fmt(from)} – ${fmt(to)}, shows "${await slice.headerRange()}"`);
      expect(got && sameDay(got.from, from) && sameDay(got.to, to)).toBe(true);
      expect(Math.abs(sum((await depositRows(slice)).map((r) => r.amount)) - (await totalDeposited(slice)))).toBeLessThan(0.01);
    });

    test('DEP-07 Custom range rejects or fixes To-before-From', { tag: '@negative' }, async ({ slice, page }) => {
      const inputs = await openCustomRange(slice);
      test.skip(!inputs, 'Custom range uses a calendar widget without date inputs – check by hand');
      const n = zonedNow(m.timeZone);
      const later = new Date(Date.UTC(n.y, n.m, n.d - 17));
      const earlier = new Date(Date.UTC(n.y, n.m, n.d - 21));
      await inputs!.nth(0).fill(iso(later));
      await inputs!.nth(1).fill(iso(earlier));
      const show = page.getByRole('button', { name: /Show these dates|Apply|Show/ }).last();
      const disabled = await show.isDisabled().catch(() => false);
      if (!disabled) await show.click();
      await slice.wait(2500);
      const t = await slice.text();
      const got = parseRange(await slice.headerRange());
      const blocked = disabled || /before|after|invalid|can.t be earlier|must be/i.test(t);
      const corrected = got && sameDay(got.from, earlier) && sameDay(got.to, later);
      note(blocked ? 'Blocked with a message' : `Shows "${await slice.headerRange()}"`);
      expect(blocked || corrected).toBe(true);
    });

    test('DEP-08 Custom range date pickers are limited', { tag: '@boundary' }, async ({ slice }) => {
      const inputs = await openCustomRange(slice);
      test.skip(!inputs, 'Custom range uses a calendar widget without date inputs – check by hand');
      const n = zonedNow(m.timeZone);
      const today = iso(new Date(Date.UTC(n.y, n.m, n.d)));
      const minAllowed = iso(new Date(Date.UTC(n.y - 3, n.m, n.d)));
      for (let i = 0; i < 2; i++) {
        const max = await inputs!.nth(i).getAttribute('max');
        const min = await inputs!.nth(i).getAttribute('min');
        note(`Picker ${i + 1}: min ${min} max ${max}`);
        expect(max && max <= today).toBeTruthy();
        expect(min && min >= minAllowed).toBeTruthy();
      }
    });

    test('DEP-09 Custom range explains where data starts', { tag: '@ui' }, async ({ slice, page }) => {
      await page.getByRole('button', { name: /Change range|More ranges/ }).first().click();
      await page.getByRole('button', { name: /^Custom range/ }).last().click();
      await slice.wait(1200);
      const t = await slice.text();
      note((t.match(/[^\n]*(start|since|earliest|from)[^\n]*/i) || ['–'])[0]);
      expect(t).toMatch(/(deposits|data) (start|begin)|since|earliest|up to 3 years/i);
    });

    test('DEP-10 Day / Week / Month chart toggle', async ({ slice }) => {
      await slice.choosePreset('This month');
      const counts: Record<string, number> = {};
      for (const g of ['Day', 'Week', 'Month']) {
        await slice.tap(g);
        await slice.wait(2000);
        counts[g] = (await slice.page.locator('[aria-label*=": $"]').count());
      }
      note(`Bars – Day ${counts.Day}, Week ${counts.Week}, Month ${counts.Month}`);
      expect(counts.Day).toBeGreaterThan(counts.Week);
      expect(counts.Week).toBeGreaterThanOrEqual(counts.Month);
    });

    test("DEP-11 Tapping a bar shows that day's detail", async ({ slice, page }) => {
      await slice.choosePreset('This month');
      const bar = (await slice.bars()).find((b) => (b.count ?? 0) > 0);
      test.skip(!bar, 'No day with a deposit this month');
      await page.getByRole('button', { name: bar!.name, exact: true }).click();
      await slice.wait(1200);
      const t = await slice.text();
      const day = bar!.label; // "Mon, Nov 23"
      note(`Tapped ${bar!.name}`);
      expect(t).toContain(day);
      expect(t).toContain('$' + bar!.amount.toLocaleString('en-US', { minimumFractionDigits: 2 }));
      expect(t).toMatch(new RegExp(`${day}\\n\\$[\\d,.]+\\n\\d+ deposits?`));
    });

    test('DEP-12 Previous / Next day arrows move the selection', async ({ slice, page }) => {
      await slice.choosePreset('This month');
      const bars = await slice.bars();
      const i = bars.findIndex((b, k) => (b.count ?? 0) > 0 && k < bars.length - 1);
      test.skip(i < 0, 'No suitable day to start from');
      await page.getByRole('button', { name: bars[i].name, exact: true }).click();
      await page.getByRole('button', { name: 'Next day' }).click();
      await slice.wait(800);
      expect(await slice.text()).toContain(bars[i + 1].label);
      await page.getByRole('button', { name: 'Previous day' }).click();
      await slice.wait(800);
      expect(await slice.text()).toContain(bars[i].label + '\n');
    });

    test('DEP-13 "Days with no deposit" matches the chart', { tag: '@data' }, async ({ slice }) => {
      await slice.choosePreset('This week');
      const t = await slice.text();
      const stat = t.match(/Days with no deposit\s*\n+(\d+) of (\d+) days/);
      test.skip(!stat, 'Stat not shown');
      const bars = (await slice.bars()).filter((b) => !/Today/.test(b.name));
      const empty = bars.filter((b) => b.count === 0 || b.amount === 0).length;
      note(`"${stat![0].replace(/\s+/g, ' ')}" vs ${empty} empty bars (excluding today)`);
      expect(+stat![1]).toBe(empty);
    });

    test('DEP-15 Sync status and Sync button shown', async ({ slice }) => {
      expect(await slice.text()).toMatch(/Synced [^\n]*ago|Synced at/);
      await expect(slice.page.getByRole('button', { name: 'Sync', exact: true })).toBeVisible(); // not pressed
    });

    test('DEP-16 Export button available', async ({ slice }) => {
      await expect(slice.page.getByRole('button', { name: 'Export', exact: true })).toBeVisible(); // not pressed
    });

    test('DEP-17 Week-over-week change is calculated correctly', { tag: '@data' }, async ({ slice }) => {
      const t = await slice.text();
      const c = t.match(/([\d.]+)%\s*\(([−+-]?\$[\d,]+\.\d{2})\)\s*vs/);
      test.skip(!c, 'No comparison shown');
      const total = await totalDeposited(slice);
      const change = money(c![2]);
      const prev = total - change;
      const expected = Math.abs(change / prev) * 100;
      note(`Shows ${c![1]}% (${c![2]}); $${change.toFixed(2)} ÷ $${prev.toFixed(2)} = ${expected.toFixed(1)}%`);
      expect(Math.abs(pct(c![1] + '%') - expected)).toBeLessThanOrEqual(0.15);
      if (change < 0) expect(t, 'a fall should carry a minus/down sign on the %').toMatch(/[−-]\s?[\d.]+%|↓|▼/);
    });

    test('DEP-18 Month progress label is correct', { tag: '@data' }, async ({ slice }) => {
      const n = zonedNow(m.timeZone);
      const wrong: string[] = [];
      for (const [p, expected] of [['This month', n.d], ['This year', days({ from: new Date(Date.UTC(n.y, 0, 1)), to: new Date(Date.UTC(n.y, n.m, n.d)) })]] as const) {
        await slice.choosePreset(p);
        const lbl = (await slice.text()).match(/(\d+) of (\d+) days so far/);
        if (!lbl) { wrong.push(`${p}: no "N of M days so far" label`); continue; }
        if (+lbl[1] !== expected && +lbl[1] !== expected - 1) wrong.push(`${p}: "${lbl[0]}", today is day ${expected}`);
      }
      note(wrong.join(' | ') || 'Labels correct');
      expect(wrong).toEqual([]);
    });
  });
}

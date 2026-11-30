import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { readiness, storeLocations, weeklyHours } from '../../src/screens';
import { int, sum } from '../../src/utils';
import type { Slice } from '../../src/slice';

const METRICS = ['TOTAL CALLS', 'CONTAINMENT', 'AVG HANDLE TIME', 'HANGUP RATE', 'REPLY SPEED', 'CUT-OFF RATE', 'TRANSFERS', 'TOOL FAILURES'];

async function followUpCounts(slice: Slice) {
  const t = await slice.text();
  const n = (k: string) => int((t.match(new RegExp('\\n' + k + '\\n(\\d+)')) || [])[1]);
  return { New: n('New'), 'In progress': n('In progress'), Done: n('Done'), All: n('All') };
}
async function search(slice: Slice, q: string) {
  const box = slice.page.getByRole('searchbox', { name: 'Search by name or phone' });
  await box.fill(q);
  await slice.wait(3000);
}
async function businessPhone(slice: Slice) {
  await slice.openSettings('Business profile');
  const v = await slice.page.locator('textarea, input').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
  return v.map((x) => x.replace(/\D/g, '')).find((x) => /^1?\d{10}$/.test(x))?.slice(-10) ?? '';
}

for (const m of ENV.merchants) {
  test.describe(`@ ${m.name}`, { tag: ['@merchant', '@voice'] }, () => {
    test.beforeEach(async ({ slice }) => {
      await slice.switchMerchant(m.name);
      await slice.openTile('Voice Assistant');
      test.skip(/don.t have a voice assistant/i.test(await slice.text()), 'No voice assistant for this merchant');
    });

    test('VOX-01 Metrics load for every period', async ({ slice }) => {
      const empty: string[] = [];
      for (const p of ['24h', '7 days', '30 days']) {
        await slice.tap(p);
        await slice.wait(3500);
        for (const k of METRICS) if (!(await slice.metric(k)) || /Loading/i.test(await slice.metric(k))) empty.push(`${p} ${k}`);
      }
      expect(empty).toEqual([]);
    });

    test('VOX-02 Call intent breakdown adds to 100%', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of ['24h', '7 days', '30 days']) {
        await slice.tap(p);
        await slice.wait(3500);
        const t = await slice.text();
        const sec = t.slice(t.indexOf('Call intent breakdown'), t.indexOf('Peak hours') > 0 ? t.indexOf('Peak hours') : undefined);
        const parts = [...sec.matchAll(/\n(\d+(?:\.\d+)?)%/g)].map((x) => +x[1]);
        if (parts.length && Math.abs(sum(parts) - 100) > 2) wrong.push(`${p}: ${parts.join('+')} = ${sum(parts)}%`);
      }
      note(wrong.join(' | ') || 'All periods add to 100% (±2)');
      expect(wrong).toEqual([]);
    });

    test('VOX-03 Cut-off rate = barge-in + truncated', { tag: '@data' }, async ({ slice }) => {
      const wrong: string[] = [];
      for (const p of ['24h', '7 days', '30 days']) {
        await slice.tap(p);
        await slice.wait(3500);
        const t = await slice.text();
        const c = t.match(/CUT-OFF RATE\s*\n([\d.]+)%\s*\nbarge-in ([\d.]+)% · truncated ([\d.]+)%/);
        if (c && Math.abs(+c[2] + +c[3] - +c[1]) > 0.2) wrong.push(`${p}: ${c[1]}% vs ${c[2]}% + ${c[3]}%`);
      }
      note(wrong.join(' | ') || 'Parts add up');
      expect(wrong).toEqual([]);
    });

    test('VOX-04 "Things to fix" matches the checklist', async ({ slice }) => {
      const r = await readiness(slice);
      const notReady = r.items.filter((i) => i.status !== 'Ready');
      note(`"${r.toFix} things to fix"; not ready: ${notReady.map((i) => i.item).join(', ') || 'none'}`);
      expect(r.toFix).toBe(notReady.length);
    });

    test("VOX-05 Number fallback uses the merchant's area code", async ({ slice }) => {
      const t = await slice.text();
      const noteLine = t.match(/near area code (\d{3})/);
      test.skip(!noteLine, 'No number fallback note');
      const phone = await businessPhone(slice);
      note(`Note says area code ${noteLine![1]}; business phone area code ${phone.slice(0, 3)}`);
      expect(noteLine![1]).toBe(phone.slice(0, 3));
    });

    test('VOX-06 Calls-today count matches the quick-jump', { tag: '@data' }, async ({ slice }) => {
      await slice.voiceTab('Conversations');
      const today = int(((await slice.text()).match(/\n(\d+)\nTODAY/) || [])[1]);
      const grid = await slice.gridStatus('Voice Assistant');
      const gridToday = int((grid.match(/(\d+) calls? today/) || [])[1]);
      note(`Conversations TODAY ${today}; grid "${grid}"`);
      test.skip(Number.isNaN(gridToday), 'Grid line has no calls-today figure');
      expect(gridToday).toBe(today);
    });

    test('VOX-07 Load more conversations', async ({ slice, page }) => {
      await slice.voiceTab('Conversations');
      const rows = page.getByRole('button', { name: /^PHONE/ });
      const before = await rows.count();
      const more = page.getByRole('button', { name: 'Load more' });
      test.skip(!(await more.isVisible().catch(() => false)), 'No "Load more" (all calls shown)');
      await more.click();
      await slice.wait(3500);
      note(`${before} → ${await rows.count()} rows`);
      expect(await rows.count()).toBeGreaterThan(before);
    });

    test('VOX-08 Follow-up status counts add up', { tag: '@data' }, async ({ slice }) => {
      await slice.voiceTab('Follow-ups');
      const c = await followUpCounts(slice);
      note(`New ${c.New} + In progress ${c['In progress']} + Done ${c.Done} vs All ${c.All}`);
      expect(c.New + c['In progress'] + c.Done).toBe(c.All);
    });

    test('VOX-09 Search follow-ups by name', async ({ slice }) => {
      await slice.voiceTab('Follow-ups');
      const t = await slice.text();
      const name = (t.match(/\n([A-Z][a-z]{2,})\n\d+[mhd] ago\n/) || [])[1];
      test.skip(!name, 'No named follow-up on the first screen');
      await search(slice, name!);
      const shown = (await slice.text()).match(/\n([A-Z][a-z]+(?: [A-Z][a-z]+)?|Unknown caller)\n\d+[mhd] ago\n/g) || [];
      note(`Searched "${name}": ${shown.length} results`);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.filter((s) => !s.includes(name!))).toEqual([]);
    });

    test('VOX-10 Search follow-ups by phone', async ({ slice }) => {
      await slice.voiceTab('Follow-ups');
      const phone = ((await slice.text()).match(/\+?1?[\s(]*(\d{3})\)?[\s-]*(\d{3})[\s-]*(\d{4})/) || []).slice(1).join('');
      test.skip(!phone, 'No phone number visible on the first screen');
      await search(slice, phone.slice(-7));
      const t = await slice.text();
      note(`Searched ${phone.slice(-7)}`);
      expect(t).not.toMatch(/No (follow-ups|results)/i);
    });

    test('VOX-11 Search with no match', { tag: '@negative' }, async ({ slice }) => {
      await slice.voiceTab('Follow-ups');
      await search(slice, 'zzqxv9');
      expect(await slice.text()).toMatch(/No (follow-ups|results|matches)|Nothing (found|matches)/i);
    });

    test('VOX-12 Search with script-like text', { tag: '@security' }, async ({ slice, page }) => {
      await slice.voiceTab('Follow-ups');
      await page.evaluate(() => ((window as any).__x = 0));
      await search(slice, '<img src=x onerror="window.__x=1">');
      expect(await page.evaluate(() => (window as any).__x)).toBe(0);
    });

    test('VOX-13 Status filter tabs', async ({ slice, page }) => {
      await slice.voiceTab('Follow-ups');
      await page.getByRole('button', { name: /^Done \d+$/ }).click();
      await slice.wait(3000);
      const t = await slice.text();
      const statuses = (t.match(/\n(New|In progress|Done)\n(?=[A-Z][^\n]*\n\d+[mhd] ago|\s*$)/g) || []).map((s) => s.trim());
      note(`Statuses shown under Done: ${[...new Set(statuses)].join(', ') || 'none / empty'}`);
      expect(statuses.filter((s) => s !== 'Done')).toEqual([]);
    });

    test('VOX-14 Open a follow-up', async ({ slice, page }) => {
      await slice.voiceTab('Follow-ups');
      const item = page.getByText(/Message from a caller|wants|asked|request/).first();
      test.skip(!(await item.count()), 'No follow-ups');
      const before = await slice.text();
      await item.click();
      await slice.wait(2500);
      expect(await slice.text()).not.toBe(before);
    });

    test('VOX-15 FAQ counts agree', { tag: '@data' }, async ({ slice }) => {
      const r = await readiness(slice);
      const qa = r.items.find((i) => i.item === 'Questions & answers');
      const m1 = qa?.detail.match(/(\d+) of (\d+) required/);
      await slice.voiceTab('Knowledge');
      const faq = ((await slice.text()).match(/FAQ\n([^\n]+)/) || [])[1] ?? '';
      const left = int((faq.match(/(\d+) required left/) || ['', '0'])[1]);
      test.skip(!m1, 'Checklist has no Q&A count');
      note(`Checklist "${qa!.detail}"; Knowledge "${faq}"`);
      expect(+m1![2] - +m1![1]).toBe(left);
    });

    test('VOX-16 Menu counts agree', { tag: '@data' }, async ({ slice }) => {
      const r = await readiness(slice);
      const menu = r.items.find((i) => i.item === 'Menu');
      const onPhone = int((menu?.detail.match(/of (\d+) items/) || [])[1]);
      await slice.voiceTab('Knowledge');
      const kn = int(((await slice.text()).match(/Menu\n(\d+) items/) || [])[1]);
      test.skip(Number.isNaN(onPhone) || Number.isNaN(kn), 'Menu counts not shown');
      note(`Checklist "${menu!.detail}"; Knowledge "${kn} items"`);
      expect(onPhone).toBe(kn);
    });

    test('VOX-17 Store location matches Business profile', { tag: '@data' }, async ({ slice, page }) => {
      const loc = (await storeLocations(slice)).toUpperCase();
      await slice.openSettings('Business profile');
      const v = await page.locator('textarea, input').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
      const street = v.find((x) => /^\d+ \S+/.test(x.trim()))?.split(/[,\n]/)[0].trim().toUpperCase() ?? '';
      const phone = v.map((x) => x.replace(/\D/g, '')).find((x) => /^1?\d{10}$/.test(x))?.slice(-10) ?? '';
      note(`Business profile: ${street} / ${phone}`);
      test.skip(!street, 'No address in Business profile');
      expect(loc).toContain(street.split(' ').slice(0, 2).join(' '));
      if (phone) expect(loc.replace(/\D/g, '')).toContain(phone);
    });

    test('VOX-18 Call forwarding status agrees', async ({ slice }) => {
      const r = await readiness(slice);
      const fwd = r.items.find((i) => i.item === 'Call forwarding');
      await slice.voiceTab('Knowledge');
      const kn = ((await slice.text()).match(/Call forwarding\n([^\n]+)/) || [])[1] ?? '';
      test.skip(!fwd || !kn, 'Call forwarding not shown');
      note(`Checklist: ${fwd!.status} (${fwd!.detail}); Knowledge: "${kn}"`);
      const on = (s: string) => /^On\b|\bOn \(/.test(s) && !/not live/i.test(s);
      expect(on(fwd!.detail) || fwd!.status === 'Ready').toBe(/^On\b/.test(kn));
    });

    test('VOX-19 Reservations status agrees', async ({ slice }) => {
      const r = await readiness(slice);
      const res = r.items.find((i) => /Appointments|reservations/i.test(i.item));
      await slice.voiceTab('Knowledge');
      const kn = await slice.text();
      const knRes = kn.match(/(Seaton|Reservations|Appointments)\n([^\n]+)/);
      test.skip(!res || !knRes, 'No reservations / appointments integration shown');
      note(`Overview: ${res!.status}; Knowledge: "${knRes![2]}"`);
      expect(res!.status === 'Ready').toBe(!/Not connected|Connect/i.test(knRes![2]));
    });

    test('VOX-20 Opening hours are plausible', { tag: '@data' }, async ({ slice }) => {
      const h = weeklyHours(await storeLocations(slice));
      test.skip(Object.keys(h).length < 7, 'Weekly hours not shown');
      const closed = Object.values(h).filter((v) => /Closed/i.test(v)).length;
      const allDay = Object.entries(h).filter(([, v]) => /midnight\s*–\s*11:59 pm|12:00 am\s*–\s*11:59 pm/i.test(v)).map(([d]) => d);
      note(Object.entries(h).map(([d, v]) => `${d} ${v}`).join(', '));
      expect(closed).toBeLessThan(6);
      expect(allDay).toEqual([]);
    });

    test('VOX-21 Call totals grow with the period', { tag: '@data' }, async ({ slice }) => {
      const tot: Record<string, number> = {};
      for (const p of ['24h', '7 days', '30 days']) {
        await slice.tap(p);
        await slice.wait(3500);
        tot[p] = int(await slice.metric('TOTAL CALLS'));
      }
      note(`24h ${tot['24h']} ≤ 7 days ${tot['7 days']} ≤ 30 days ${tot['30 days']}`);
      expect(tot['24h']).toBeLessThanOrEqual(tot['7 days']);
      expect(tot['7 days']).toBeLessThanOrEqual(tot['30 days']);
    });

    test('VOX-22 Follow-ups badge matches New', { tag: '@data' }, async ({ slice, page }) => {
      const label = (await page.getByRole('button', { name: /^Follow-ups, \d+ new/ }).getAttribute('aria-label')) ?? '';
      await slice.voiceTab('Follow-ups');
      const c = await followUpCounts(slice);
      note(`Badge "${label}" vs New ${c.New}`);
      expect(int(label)).toBe(c.New);
    });
  });
}

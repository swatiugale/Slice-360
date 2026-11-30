import { test, expect, note, manual } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { readiness, storeLocations, weeklyHours } from '../../src/screens';
import { int, section } from '../../src/utils';

const P = ENV.primary;

test.describe('Voice Assistant – core checks', { tag: ['@core', '@voice'] }, () => {
  test.beforeEach(async ({ slice }) => {
    await slice.switchMerchant(P.name);
    await slice.openTile('Voice Assistant');
  });

  test('VA-01 Calls list: time, caller, length, summary', async ({ slice, page }) => {
    await slice.voiceTab('Conversations');
    const row = page.getByRole('button', { name: /^PHONE/ }).first();
    test.skip((await row.count()) === 0, 'No calls listed');
    const txt = (await row.innerText()).replace(/\s+/g, ' ');
    note(`First row: "${txt.slice(0, 140)}…"`);
    expect(txt, 'caller number or name').toMatch(/\+1 \(\d{3}\)|\(\d{3}\) \d{3}-\d{4}|\d{3}-\d{3}-\d{4}/);
    expect(txt, 'call length').toMatch(/\d+m \d+s|\d+:\d{2} min|\d+s\b/);
  });

  test('VA-02 Call transcript, reply times, summary', async ({ slice, page }) => {
    await slice.voiceTab('Conversations');
    const row = page.getByRole('button', { name: /^PHONE/ }).first();
    test.skip((await row.count()) === 0, 'No calls listed');
    await row.click();
    await slice.wait(4000);
    const tx = section(await slice.text(), 'Transcript', 2000);
    note(`Play ${/Play/.test(tx) ? '✓' : '✗'} · reply times ${/reply \d+ ms/.test(tx) ? '✓' : '✗'} · language ${/· [A-Z]{2}\b/.test(tx) ? '✓' : '✗'}`);
    expect(tx).toMatch(/Play/);
    expect(tx).toMatch(/reply \d+ ms/);
    expect(tx, 'no stage directions like [warmly] in the transcript').not.toMatch(/\[(warmly|cheerfully|softly|laughs)[^\]]*\]/i);
    await page.getByRole('button', { name: 'Back', exact: true }).click().catch(() => {});
  });

  test('VA-13 (app) Transfer setup matches dashboard', async ({ slice }) => {
    const r = await readiness(slice);
    const fwd = r.items.find((i) => i.item === 'Call forwarding');
    const transfers = int(await slice.metric('TRANSFERS'));
    note(`Call forwarding: ${fwd?.status} (${fwd?.detail}); TRANSFERS = ${transfers}`);
    if (fwd && fwd.status !== 'Ready') expect(transfers, 'no transfers should be counted while forwarding is not live').toBe(0);
  });

  test('VA-25 Overview period switch', async ({ slice }) => {
    const per: Record<string, string> = {};
    for (const p of ['24h', '7 days', '30 days']) {
      await slice.tap(p);
      await slice.wait(3500);
      per[p] = `${await slice.metric('TOTAL CALLS')} calls, ${await slice.metric('CONTAINMENT')} containment`;
    }
    note(Object.entries(per).map(([k, v]) => `${k}: ${v}`).join(' | '));
    expect(per['24h']).not.toBe(per['30 days']);
    expect(per['7 days']).not.toBe(per['30 days']);
  });

  test('VA-26 Readiness checklist matches setup', async ({ slice }) => {
    const r = await readiness(slice);
    const notReady = r.items.filter((i) => i.status !== 'Ready');
    note(`"${r.toFix} things to fix"; not ready: ${notReady.map((i) => `${i.item} (${i.status})`).join(', ') || 'none'}`);
    expect(r.toFix).toBe(notReady.length);
  });

  test('VA-27 Assistant number is local', async ({ slice, page }) => {
    const t = await slice.text();
    const num = t.match(/REACHABLE ON[\s\S]{0,40}?\+1 \((\d{3})\)/) || t.match(/\+1 \((\d{3})\) \d{3}-\d{4}/);
    await slice.openSettings('Business profile');
    const vals = await page.locator('textarea, input').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    const phone = vals.map((v) => v.replace(/\D/g, '')).find((v) => /^1?\d{10}$/.test(v)) || '';
    const bizArea = phone.slice(-10, -7);
    test.skip(!num || !bizArea, 'Assistant number or business phone not found');
    note(`Assistant +1 (${num![1]}) vs business phone area code ${bizArea}`);
    expect(num![1]).toBe(bizArea);
  });

  test('VA-28 FAQ sections and counts', async ({ slice, page }) => {
    await slice.voiceTab('Knowledge');
    await page.getByRole('button', { name: /^FAQ/ }).click();
    await slice.wait(4000);
    const t = await slice.text();
    const cnt = t.match(/(\d+) of (\d+) answered/);
    const req = t.match(/REQUIRED · (\d+) OF (\d+)/i);
    note(`"${cnt?.[0]}", ${req?.[0]}`);
    expect(cnt).not.toBeNull();
    expect(req).not.toBeNull();
    expect(+req![1]).toBeLessThanOrEqual(+req![2]);
  });

  test('VA-29 FAQ booking answer matches agent', async ({ slice, page }) => {
    const r = await readiness(slice);
    await slice.voiceTab('Knowledge');
    await page.getByRole('button', { name: /^FAQ/ }).click();
    await slice.wait(4000);
    const t = await slice.text();
    const ans = (t.match(/How can customers book an appointment\?\n([^\n]+)/) || t.match(/reservation[^\n]*\?\n([^\n]+)/i) || [])[1];
    test.skip(!ans, 'No booking question on this FAQ');
    const bookingConnected = r.items.some((i) => /Appointments|reservations/i.test(i.item) && i.status === 'Ready');
    note(`FAQ booking answer: "${ans}"; booking system connected: ${bookingConnected}`);
    if (!bookingConnected) expect(ans, 'agent cannot book on the call when booking is not connected').not.toMatch(/on this call|book (it )?(for you|now)/i);
  });

  test('VA-30 Store locations', async ({ slice }) => {
    const t = await storeLocations(slice);
    const h = weeklyHours(t);
    note('Hours: ' + Object.entries(h).map(([d, v]) => `${d} ${v}`).join(', '));
    expect(t).toMatch(/\d+ [A-Za-z]/); // street address
    expect(t).toMatch(/\(\d{3}\) \d{3}-\d{4}|\+1/);
    expect(Object.keys(h).length).toBe(7);
  });

  test('VA-31 Location name shown in full', async ({ slice }) => {
    const t = await storeLocations(slice);
    const first = P.name.split(' ')[0];
    const names = (t.match(new RegExp('\\n(' + first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n]*)', 'g')) || []).map((s) => s.trim());
    note(`Location name(s): ${names.join(' | ')}`);
    test.skip(names.length === 0, 'Location name not shown');
    expect(names.some((n) => n === P.name || n.length >= P.name.length - 1)).toBe(true);
  });

  test('VA-32 Follow-ups show name and number', async ({ slice }) => {
    await slice.voiceTab('Follow-ups');
    const t = section(await slice.text(), 'All\n', 3000);
    const unknown = (t.match(/Unknown caller/g) || []).length;
    const sameNumber = (t.match(/same number they.re calling from/gi) || []).length;
    note(`First screen: "Unknown caller" ×${unknown}, "same number they're calling from" ×${sameNumber}`);
    expect(unknown + sameNumber).toBe(0);
  });

  test('VA-33 Urgent follow-ups stand out', async ({ slice }) => {
    await slice.voiceTab('Follow-ups');
    const t = await slice.text();
    const urgent = t.match(/[^\n]*(allerg|throat|ambulance|emergency|urgent|injur)[^\n]*\n(?:[^\n]*\n){0,2}/i);
    test.skip(!urgent, 'No urgent-sounding follow-up on the first screen');
    note(`"${urgent![0].split('\n')[0].slice(0, 100)}…"`);
    expect(urgent![0]).toMatch(/Urgent/i);
  });

  test('VA-47 Hours: website vs agent data', async () => {
    manual('Compare the merchant website hours with Voice Assistant › Knowledge › Store locations by hand (website is outside the app).');
  });

  test('VA-48 Agent can give the website email', async () => {
    manual('Check the website contact email is real (not a placeholder) and that Slice OS has an email the agent can give.');
  });

  test('CRIT-01 Opening hours are correct (no test settings left)', { tag: '@smoke' }, async ({ slice }) => {
    const h = weeklyHours(await storeLocations(slice));
    const closed = Object.values(h).filter((v) => /Closed/i.test(v)).length;
    const allDay = Object.entries(h).filter(([, v]) => /midnight\s*–\s*11:59 pm|12:00 am\s*–\s*11:59 pm/i.test(v));
    note('Hours: ' + Object.entries(h).map(([d, v]) => `${d} ${v}`).join(', '));
    expect(closed, 'closed 6 or more days a week').toBeLessThan(6);
    expect(allDay.map(([d]) => d), 'single 24-hour day (test setting?)').toEqual([]);
  });
});

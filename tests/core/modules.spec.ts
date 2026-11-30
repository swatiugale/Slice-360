import { test, expect, note, manual, notRun } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { days, money, parseRange, sum } from '../../src/utils';
import { depositRows, totalDeposited } from '../../src/screens';

const P = ENV.primary;

test.describe('Modules – core checks', { tag: ['@core', '@modules'] }, () => {
  test.beforeEach(async ({ slice }) => {
    await slice.switchMerchant(P.name);
  });

  // ---------- Support ----------
  test('MOD-01 Support: chat opens', async ({ slice, page }) => {
    await slice.openTile('Support');
    await page.getByRole('button', { name: /Chat with support/ }).click(); // opens the chat only; nothing is typed or sent
    await slice.wait(5000);
    const frames = await Promise.all(page.frames().map((f) => f.locator('body').innerText().catch(() => '')));
    const chat = frames.join('\n') + (await slice.text());
    expect(chat).toMatch(/How can we help|Hi |Message|Type your message/i);
  });

  test('MOD-21 Support requests show a subject', async ({ slice }) => {
    await slice.openTile('Support');
    const t = await slice.text();
    const reqs = (t.match(/#\d{6,}/g) || []).length;
    const noSubject = (t.match(/\(no subject\)/g) || []).length;
    note(`${reqs} requests; "(no subject)" on ${noSubject}`);
    test.skip(reqs === 0, 'No support requests for this merchant');
    expect(noSubject).toBe(0);
  });

  test('MOD-22 Open a support request', async ({ slice, page }) => {
    await slice.openTile('Support');
    const row = page.getByRole('button', { name: /^#\d{6,}/ }).first();
    test.skip((await row.count()) === 0, 'No support requests for this merchant');
    const id = ((await row.innerText()).match(/#\d+/) || [''])[0];
    const before = await slice.text();
    await row.click();
    await slice.wait(3000);
    const after = await slice.text();
    note(`Tapped ${id}`);
    expect(after, 'tapping a request should open its details').not.toBe(before);
  });

  test('MOD-23 Support chat greets the user', async ({ slice, page }) => {
    await slice.openTile('Support');
    await page.getByRole('button', { name: /Chat with support/ }).click();
    await slice.wait(6000);
    const frames = await Promise.all(page.frames().map((f) => f.locator('body').innerText().catch(() => '')));
    const greet = (frames.join('\n').match(/Hi [^\n!]*/) || [''])[0];
    test.skip(!greet, 'Chat greeting not readable (chat widget did not load)');
    note(`Chat greets "${greet}"`);
    expect(greet).toContain(ENV.userFirstName);
  });

  // ---------- Deposits ----------
  test('MOD-02 Deposits list matches merchant', async ({ slice }) => {
    await slice.openTile('Deposits');
    const rows = await depositRows(slice);
    test.skip(rows.length === 0, 'No deposits in the default period');
    note(`${rows.length} deposits: ${rows.map((r) => r.date).join(', ')}`);
    const d = rows.map((r) => parseRange(r.date)!.from.getTime());
    expect(d, 'newest first').toEqual([...d].sort((a, b) => b - a));
    expect(rows.every((r) => /^BR-\d+$/.test(r.batch))).toBe(true);
  });

  test('MOD-03 Deposits total adds up', { tag: '@data' }, async ({ slice }) => {
    await slice.openTile('Deposits');
    const rows = await depositRows(slice);
    const total = await totalDeposited(slice);
    note(`Sum of listed deposits $${sum(rows.map((r) => r.amount)).toFixed(2)} vs TOTAL DEPOSITED $${total.toFixed(2)}`);
    expect(Math.abs(sum(rows.map((r) => r.amount)) - total)).toBeLessThan(0.01);
  });

  test('MOD-04 Deposits empty state', async ({ slice }) => {
    await slice.openTile('Deposits');
    await slice.choosePreset('Today');
    const t = await slice.text();
    const rows = await depositRows(slice);
    if (rows.length === 0) expect(t).toMatch(/hasn.t come in yet|No deposits|pending/i);
    else note(`Today already has ${rows.length} deposit(s)`);
  });

  test('MOD-16 Deposits compares like with like', { tag: '@data' }, async ({ slice }) => {
    await slice.openTile('Deposits');
    const t = await slice.text();
    const vs = t.match(/vs ([A-Z][a-z]{2} \d{1,2}\s*–\s*(?:[A-Z][a-z]{2} )?\d{1,2})/);
    const cur = await slice.headerRange();
    test.skip(!vs || !cur, 'No comparison shown');
    note(`"${cur}" compared with "${vs![1]}"`);
    expect(days(parseRange(vs![1])!)).toBe(days(parseRange(cur)!));
  });

  test('MOD-17 Deposits daily average', { tag: '@data' }, async ({ slice }) => {
    await slice.openTile('Deposits');
    const t = await slice.text();
    const m = t.match(/Daily average \$([\d,.]+) · (?:all )?(\d+) days?/);
    test.skip(!m, 'No daily average shown');
    const avg = money(m![1]);
    const stated = +m![2];
    const total = await totalDeposited(slice);
    const bars = await slice.bars();
    const depositDays = bars.filter((b) => (b.count ?? 0) > 0 || b.amount > 0).length;
    const closedDays = bars.filter((b) => !/Today/.test(b.name)).length; // days that are over
    note(`"Daily average $${m![1]} · ${stated} days"; total $${total.toFixed(2)}; ${depositDays} days with deposits; ${closedDays} finished days`);
    const overDepositDays = depositDays > 0 && Math.abs(avg - total / depositDays) < 0.02;
    const overFinishedDays = stated === closedDays && Math.abs(avg - total / stated) < 0.02;
    expect(overDepositDays || overFinishedDays, 'average should use days with deposits, or only days that are over').toBe(true);
  });

  // ---------- POS ----------
  test('MOD-05 POS date range filter', async ({ slice }) => {
    await slice.openTile('POS Analytics');
    await slice.choosePreset('This month');
    const net = async () => ((await slice.text()).match(/NET SALES[\s\S]{0,60}?(\$[\d,]+\.\d{2})/) || [])[1];
    const m = await net();
    const r1 = await slice.headerRange();
    await slice.choosePreset('This week');
    const w = await net();
    const r2 = await slice.headerRange();
    note(`This month ${m} (${r1}) → This week ${w} (${r2})`);
    expect(r2).not.toBe(r1);
    expect(w).not.toBe(m);
  });

  test('MOD-18 POS earliest-data message', { tag: '@data' }, async ({ slice }) => {
    await slice.openTile('POS Analytics');
    const t = await slice.text();
    const msg = t.match(/No sales data before ([A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2})/);
    test.skip(!msg, 'No earliest-data message on this merchant');
    const cutoff = parseRange(msg![1].split(', ')[1])!.from.getTime();
    const earlier = (await slice.bars()).filter((b) => parseRange(b.label.split(', ')[1])!.from.getTime() < cutoff && b.amount > 0);
    note(`"${msg![0]}"; bars with sales before it: ${earlier.map((b) => b.label).join(', ') || 'none'}`);
    expect(earlier).toEqual([]);
  });

  test('MOD-19 POS categories', async ({ slice }) => {
    await slice.openTile('POS Analytics');
    const t = await slice.text();
    const ts = t.match(/Your top seller\s*\n+([^\n]+)/);
    test.skip(!ts, 'No top seller (no item data for this POS)');
    note(`Top seller: ${ts![1]}`);
    expect(ts![1]).not.toMatch(/Uncategori[sz]ed/i);
  });

  test('MOD-20 POS key numbers', async ({ slice }) => {
    await slice.openTile('POS Analytics');
    const t = await slice.text();
    const paid = t.match(/Paid orders\s*\n(\d[\d,]*)\n([^\n]+)/);
    const voids = t.match(/Voids\s*\n(\d[\d,]*)\n([^\n]+)/);
    note(`${paid?.[1]} paid orders (${paid?.[2]}); voids ${voids?.[1]} (${voids?.[2]})`);
    expect(paid).not.toBeNull();
    expect(paid![2]).toMatch(/card/);
    expect(paid![2]).toMatch(/cash/);
    expect(voids).not.toBeNull();
  });

  // ---------- Website / Capital ----------
  test('MOD-07 Website screen', async ({ slice }) => {
    await slice.openTile('Website');
    const t = await slice.text();
    note((t.match(/(website yet[^\n]*|Preview my new site|Your site is live[^\n]*|Make a request)/i) || ['?'])[0]);
    expect(t).toMatch(/website yet|Make a request|Preview|live|Visitors/i);
  });

  test('MOD-09 Capital offer details', async ({ slice }) => {
    await slice.openTile('Capital');
    notRun('"Show me my offer" is not pressed – it may start a funding application.');
  });

  test('MOD-10 Capital: no action without confirm', async ({ slice }) => {
    await slice.openTile('Capital');
    notRun('Not pressed (see MOD-09).');
  });

  // ---------- Settings ----------
  test('MOD-11 Settings: right user', async ({ slice }) => {
    await slice.openSettings();
    const t = await slice.text();
    note((t.match(/\n([^\n]+)\n(Owner|Admin|Staff|Accountant|Website [Dd]eveloper)[^\n]*/) || ['?'])[0].trim().replace(/\n/g, ' · '));
    expect(t).toMatch(new RegExp(ENV.userFirstName + '[^\\n]*\\n(Owner|Admin|Staff|Accountant|Website [Dd]eveloper)'));
    expect(t).toContain(P.name);
  });

  test('MOD-12 Settings: business info matches', { tag: '@data' }, async ({ slice, page }) => {
    await slice.openSettings('Business profile');
    const vals = await page.locator('textarea, input').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value.trim()));
    note('Business profile: ' + vals.filter(Boolean).join(' · '));
    expect(vals).toContain(P.name);
    expect(vals.some((v) => /^\+?1?[\s(]*\d{3}[)\s-]*\d{3}[\s-]*\d{4}$/.test(v)), 'phone on file').toBe(true);
    const street = vals.find((v) => /^\d+ \w+/.test(v));
    expect(street, 'address on file').toBeTruthy();
    // address must match Voice Assistant › Knowledge › Store locations
    await slice.voiceTab('Knowledge');
    await page.getByRole('button', { name: /^Store locations/ }).click();
    await slice.wait(3500);
    const loc = (await slice.text()).toUpperCase();
    expect(loc).toContain(street!.split(/[,\n]/)[0].toUpperCase().split(' ').slice(0, 2).join(' '));
  });

  test('MOD-24 Debug mode shows Test assistant', async ({ slice }) => {
    await slice.openSettings('Business profile');
    await expect(slice.page.getByText('Debug mode')).toBeVisible();
    manual('Debug mode is a setting change – toggle it by hand and check that "Test assistant" appears on the Voice screen.');
  });

  test('MOD-25 Business details read-only', { tag: '@security' }, async ({ slice, page }) => {
    await slice.openSettings('Business profile');
    const fields = page.locator('textarea, input:not([type=hidden])');
    const editable = await fields.evaluateAll((els) => els.filter((e) => !(e as HTMLInputElement).readOnly && !(e as HTMLInputElement).disabled).length);
    expect(await slice.text()).toMatch(/Contact your Slice rep/);
    expect(editable).toBe(0);
  });

  // ---------- Notifications ----------
  test('MOD-26 Notifications name merchant and caller', async ({ slice }) => {
    const dlg = await slice.openNotifications();
    const items = ((await dlg.innerText()).match(/\n((Your voice assistant|A caller)[^\n]+)/g) || []).map((s) => s.trim()).slice(0, 5);
    test.skip(items.length === 0, 'No voice notifications to check');
    note(items.map((i) => `"${i}"`).join(' | '));
    const generic = items.filter((i) => !/\(\d{3}\)|\+1|\d{3}-\d{4}/.test(i) && !i.includes(P.name.split(' ')[0]));
    expect(generic, 'notifications should say which merchant and which caller').toEqual([]);
  });
});


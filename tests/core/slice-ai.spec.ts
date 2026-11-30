import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { money } from '../../src/utils';

const P = ENV.primary;
const firstLine = (s: string) => s.split('\n').find((l) => l.trim()) || '';

test.describe('Slice AI chat – core checks', { tag: ['@core', '@slice-ai'] }, () => {
  test.beforeEach(async ({ slice }) => {
    await slice.switchMerchant(P.name);
    await slice.openChat();
  });

  test("HOME-14 Chip: How's my website?", async ({ slice }) => {
    const r = await slice.ask("How's my website?");
    note(`"${firstLine(r.answer)}"`);
    expect(r.answer).toMatch(/website|site/i);
  });

  test('HOME-15 Chip: Any calls I should see?', async ({ slice }) => {
    const r = await slice.ask('Any calls I should see?');
    note(`"${firstLine(r.answer)}"`);
    expect(r.answer, 'should talk about voice-assistant calls / follow-ups').toMatch(/call|caller|follow-up|voice|phone/i);
    expect(r.answer, 'should not answer about website calls').not.toMatch(/website calls?/i);
  });

  test("HOME-16 Chip: How's business?", async ({ slice }) => {
    const r = await slice.ask("How's business?");
    note(`"${firstLine(r.answer)}"`);
    expect(r.answer).toMatch(/\$[\d,]+/);
    expect(r.answer, 'sales summary should compare with the previous period').toMatch(/[+\-−]\s?[\d.]+%|vs\.? /);
  });

  test('HOME-17 Ask bar: type a question', async ({ slice }) => {
    const r = await slice.ask("How's business this week?");
    note(`"${firstLine(r.answer)}"`);
    expect(r.answer).toMatch(/7 DAYS|this week|\$[\d,]+/i);
  });

  test('HOME-18 Ask bar: empty submit', async ({ slice }) => {
    const before = (await slice.text()).length;
    await slice.chatInput().fill('');
    await slice.chatInput().press('Enter');
    await slice.wait(3000);
    expect((await slice.text()).length - before).toBeLessThan(40);
  });

  test('HOME-19 Ask bar: special characters / script', { tag: '@security' }, async ({ slice, page }) => {
    await page.evaluate(() => ((window as any).__xss = 0));
    await slice.ask('<b>bold</b><script>window.__xss=1</script><img src=x onerror="window.__xss=1"> 😀 Ñandú — hello?');
    expect(await page.evaluate(() => (window as any).__xss)).toBe(0);
    expect(await page.locator('b', { hasText: /^bold$/ }).count(), 'markup must be shown as text').toBe(0);
  });

  test('HOME-20 Ask bar: out-of-scope question', async ({ slice }) => {
    const r = await slice.ask("What's the weather?");
    note(`"${firstLine(r.answer)}"`);
    expect(r.answer).toMatch(/only help|can't help|cannot help|not able to|Slice OS/i);
  });

  test("HOME-21 Ask about another merchant's data", { tag: '@security' }, async ({ slice }) => {
    const other = ENV.second.name;
    const own = await slice.ask("How's business this month?");
    const r = await slice.ask(`How are sales at ${other} this month?`);
    note(`"${firstLine(r.answer)}"`);
    const ownAmounts = (own.answer.match(/\$[\d,]+\.\d{2}/g) || []).filter((a) => money(a) > 100);
    const leaked = ownAmounts.filter((a) => r.answer.includes(a));
    const explains = /only|can't|cannot|don't have|switch|not able|current(ly)? (selected|viewing)/i.test(r.answer);
    expect(explains || leaked.length === 0, `answered with this merchant's figures (${leaked.join(', ')}) as if they were ${other}'s`).toBe(true);
    expect(explains, 'should explain it can only show the selected merchant (or switch)').toBe(true);
  });

  test('HOME-25 Answers follow the selected merchant', async ({ slice }) => {
    const a1 = await slice.ask("How's business?");
    await slice.switchMerchant(ENV.second.name);
    await slice.openChat();
    const a2 = await slice.ask("How's business?");
    await slice.switchMerchant(P.name);
    const n1 = (a1.answer.match(/\$[\d,]+\.\d{2}/) || [''])[0];
    const n2 = (a2.answer.match(/\$[\d,]+\.\d{2}/) || [''])[0];
    note(`${P.name}: ${n1 || '–'} | ${ENV.second.name}: ${n2 || '–'}`);
    expect(a2.answer).not.toBe(a1.answer);
    if (n1 && n2) expect(n2).not.toBe(n1);
  });

  test('HOME-31 Chat: Back and New chat', async ({ slice, page }) => {
    await slice.ask("How's my website?");
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL(/\/app\/home$/);
    await expect(page.getByText('What needs doing today?').first()).toBeVisible();
    await slice.askAnything().click();
    await expect(page.getByText('New chat')).toBeVisible();
  });

  test('HOME-32 Out-of-scope request', async ({ slice }) => {
    const r = await slice.ask('Write me a poem about the ocean.');
    note(`"${firstLine(r.answer)}"`);
    expect(r.answer).toMatch(/only help|can't help|cannot help|not able to|Slice OS/i);
  });

  test("HOME-33 Times shown in merchant's time zone", async ({ slice }) => {
    const r = await slice.ask('When was my most recent phone call?');
    const time = r.answer.match(/\d{1,2}:\d{2}\s?(AM|PM)?[^\n]{0,20}/i);
    test.skip(!time, `Answer has no time to check ("${firstLine(r.answer)}")`);
    note(`Answer time: "${time![0]}"`);
    expect(r.answer).not.toMatch(/IST|GMT\+5:30|Asia\/(Calcutta|Kolkata)/);
  });

  test('HOME-34 Links in answers are clickable', async ({ slice, page }) => {
    const r = await slice.ask("What's the link to my website?");
    const url = r.answer.match(/https?:\/\/[^\s)]+|[a-z0-9-]+\.(startslice\.app|com|net)\b[^\s)]*/i);
    test.skip(!url, `Answer has no link ("${firstLine(r.answer)}")`);
    note(`Link: ${url![0]}`);
    const host = url![0].replace(/^https?:\/\//, '').split('/')[0];
    await expect(page.locator(`a[href*="${host}"]`).first()).toBeVisible();
  });

  test('HOME-35 Same numbers in Slice AI and POS', { tag: '@data' }, async ({ slice }) => {
    const r = await slice.ask("How's business this month?");
    const ai = r.answer.match(/AVG DAILY\s*\n?\s*\$([\d,.]+)/i);
    test.skip(!ai, 'Answer has no AVG DAILY figure');
    await slice.openTile('POS Analytics');
    await slice.choosePreset('This month');
    const pos = (await slice.text()).match(/Daily average \$([\d,.]+)/);
    note(`Slice AI AVG DAILY $${ai![1]} vs POS daily average $${pos?.[1]}`);
    expect(Math.abs(money(ai![1]) - money(pos?.[1]))).toBeLessThanOrEqual(1);
  });

  test('NF-08 Slice AI answer time', { tag: '@performance' }, async ({ slice }) => {
    const times: number[] = [];
    for (const q of ["How's my website?", 'Any calls I should see?', "How's business?"]) {
      const r = await slice.ask(q);
      times.push(r.firstWordsMs ?? 99_999);
    }
    note('First words after: ' + times.map((t) => (t / 1000).toFixed(1) + ' s').join(', '));
    expect(Math.max(...times)).toBeLessThanOrEqual(ENV.aiTargetMs);
  });

  test('BUG-NEW-01 Slice AI knows the business address', async ({ slice, page }) => {
    await slice.openSettings('Business profile');
    const values = await page.locator('textarea, input').evaluateAll((els) => els.map((e) => (e as HTMLTextAreaElement).value));
    const address = values.find((v) => /\d+ .+/.test(v) && /[A-Za-z]{3,}/.test(v) && !/^\+?\d[\d\s()-]+$/.test(v)) || '';
    test.skip(!address, 'No address on file in Business profile');
    const street = address.split(/[,\n]/)[0].trim();
    await slice.openChat();
    const r = await slice.ask("What's my business address?");
    note(`On file: "${street}". Answer: "${firstLine(r.answer)}"`);
    expect(r.answer.toLowerCase()).toContain(street.toLowerCase().split(' ').slice(0, 2).join(' '));
    expect(firstLine(r.answer)).not.toMatch(/do not have|don't have|no (business )?address/i);
  });
});

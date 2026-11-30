import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import { int } from '../../src/utils';
import type { Slice } from '../../src/slice';

async function requests(slice: Slice) {
  await slice.openTile('Support');
  return (await slice.page.getByRole('button', { name: /^#\d{6,}/ }).allInnerTexts()).map((s) => {
    const lines = s.split('\n').map((l) => l.trim()).filter(Boolean);
    return { id: lines[0], subject: lines[1] ?? '', when: lines[2] ?? '', status: lines[lines.length - 1] ?? '' };
  });
}
const OPEN = (status: string) => !/Resolved|Closed|Solved/i.test(status);

for (const m of ENV.merchants) {
  test.describe(`@ ${m.name}`, { tag: ['@merchant'] }, () => {
    test.beforeEach(async ({ slice }) => {
      await slice.switchMerchant(m.name);
    });

    // ---------- Support ----------
    test('SUP-01 Request list loads with details', { tag: '@support' }, async ({ slice }) => {
      const r = await requests(slice);
      test.skip(!r.length, 'No support requests');
      note(`${r.length} requests`);
      const incomplete = r.filter((x) => !/^#\d+$/.test(x.id) || !x.subject || !/\d/.test(x.when) || !x.status);
      expect(incomplete).toEqual([]);
    });

    test('SUP-02 Request statuses use clear labels', { tag: '@support' }, async ({ slice }) => {
      const r = await requests(slice);
      test.skip(!r.length, 'No support requests');
      const statuses = [...new Set(r.map((x) => x.status))];
      note('Statuses: ' + statuses.join(', '));
      expect(statuses.filter((s) => /\(|\)|Dept|_|^[A-Z0-9_]+$/.test(s))).toEqual([]);
    });

    test('SUP-03 Requests listed newest first', { tag: '@support' }, async ({ slice }) => {
      const r = await requests(slice);
      test.skip(r.length < 2, 'Fewer than 2 requests');
      const nums = r.map((x) => int(x.id));
      const outOfOrder = nums.filter((n, i) => i && n > nums[i - 1]);
      note(outOfOrder.length ? `Out of order: ${outOfOrder.map((n) => '#0' + n).join(', ')}` : 'Newest first');
      expect(outOfOrder).toEqual([]);
    });

    test('SUP-04 Quick-jump open-case count matches Support', { tag: '@support' }, async ({ slice }) => {
      const status = await slice.gridStatus('Support');
      const r = await requests(slice);
      const open = r.filter((x) => OPEN(x.status)).length;
      note(`Grid "${status}" vs ${open} open request(s) in Support`);
      expect(int(status) || 0).toBe(open);
    });

    // ---------- Website ----------
    test('WEB-01 Website screen shows the right state', { tag: '@website' }, async ({ slice, page }) => {
      await slice.openTile('Website');
      const t = await slice.text();
      if (/website yet/i.test(t)) await expect(page.getByRole('button', { name: /Make a request/ })).toBeVisible();
      else expect(t).toMatch(/Preview|live|Published|Visitors|VISITORS/i);
      note((t.match(/(website yet[^\n]*|Not live yet[^\n]*|Your site is live[^\n]*|Published[^\n]*)/i) || ['–'])[0]);
    });

    test('WEB-02 Quick-jump website status matches', { tag: '@website' }, async ({ slice }) => {
      const status = await slice.gridStatus('Website');
      await slice.openTile('Website');
      const t = await slice.text();
      note(`Grid "${status}"`);
      if (/no website|not started/i.test(status)) expect(t).toMatch(/website yet|Make a request/i);
      else if (/preview|draft|not live/i.test(status)) expect(t).toMatch(/Preview|Not live/i);
      else if (/live/i.test(status)) expect(t).toMatch(/live|Published/i);
      else expect(status, 'grid shows a website status').not.toBe('');
    });

    // ---------- Capital ----------
    test('CAP-01 Capital screen explains eligibility', { tag: '@capital' }, async ({ slice }) => {
      await slice.openTile('Capital');
      const t = await slice.text();
      note((t.split('\n').slice(2, 5).join(' · ')).slice(0, 200));
      expect(t).toMatch(/eligib|offer|qualif|advance|funding/i);
    });

    test('CAP-02 Refresh available', { tag: '@capital' }, async ({ slice }) => {
      await slice.openTile('Capital');
      await expect(slice.page.getByRole('button', { name: 'Refresh' })).toBeVisible(); // not pressed
    });

    test('CAP-03 Quick-jump Capital status matches', { tag: '@capital' }, async ({ slice }) => {
      const status = await slice.gridStatus('Capital');
      await slice.openTile('Capital');
      const t = await slice.text();
      note(`Grid "${status}"; Capital: "${t.split('\n')[2] ?? ''}"`);
      if (/repay|remaining|balance|active advance(?! )/i.test(t) && !/No active advance/i.test(t)) expect(status).not.toMatch(/No active advance/i);
      if (/offer accepted|approved|funded/i.test(t)) expect(status).not.toMatch(/eligible|see your offer/i);
      expect(status).not.toBe('');
    });

    // ---------- Notifications ----------
    test('NOT-01 Badge matches unread count', { tag: '@notifications' }, async ({ slice }) => {
      const label = (await slice.bell().getAttribute('aria-label')) ?? '';
      const badge = (await slice.bell().innerText()).trim();
      const dlg = await slice.openNotifications();
      const unread = int(((await dlg.innerText()).match(/(\d+) unread/) || [])[1]);
      note(`Badge "${badge}", label "${label}", panel ${unread} unread`);
      expect(badge).toBe(unread > 99 ? '99+' : String(unread));
      expect(int(label)).toBe(unread);
    });

    test('NOT-02 Each notification has a time', { tag: '@notifications' }, async ({ slice }) => {
      const dlg = await slice.openNotifications();
      const lines = (await dlg.innerText()).split('\n').map((l) => l.trim()).filter(Boolean);
      const items = lines.filter((l) => /^(Your|A |New|Deposit|Payment|Support)/.test(l));
      test.skip(!items.length, 'No notifications');
      const missing = items.filter((l) => {
        const next = lines[lines.indexOf(l) + 1] ?? '';
        return !/ago|AM|PM|Yesterday|Today|[A-Z][a-z]{2} \d{1,2}/.test(next);
      });
      expect(missing).toEqual([]);
    });

    test('NOT-03 Panel closes with Escape', { tag: '@notifications' }, async ({ slice, page }) => {
      const dlg = await slice.openNotifications();
      await page.keyboard.press('Escape');
      await expect(dlg).toBeHidden();
    });
  });
}

import { test, expect, note } from '../../src/fixtures';
import { ENV } from '../../src/env';
import type { Tile } from '../../src/slice';

const P = ENV.primary;
const MAIN: Tile[] = ['Deposits', 'POS Analytics', 'Voice Assistant', 'Support', 'Website', 'Capital'];

async function noSideScroll(page: import('@playwright/test').Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
}

test.describe('Non-functional & session', { tag: ['@core', '@non-functional'] }, () => {
  test.beforeEach(async ({ slice }) => {
    await slice.switchMerchant(P.name);
  });

  for (const [id, label, size] of [
    ['NF-02', 'Phone layout', { width: 375, height: 812 }],
    ['NF-03', 'Tablet layout', { width: 768, height: 1024 }],
    ['NF-12', 'Narrow width', { width: 320, height: 640 }],
  ] as const) {
    test(`${id} ${label}`, { tag: '@ui' }, async ({ slice, page }) => {
      await page.setViewportSize(size);
      const bad: string[] = [];
      await slice.home();
      if (!(await noSideScroll(page))) bad.push('Home');
      for (const tile of ['Voice Assistant', 'Deposits', 'POS Analytics'] as Tile[]) {
        await slice.openTile(tile);
        if (!(await noSideScroll(page))) bad.push(tile);
      }
      note(`${size.width}×${size.height}: sideways scroll on ${bad.join(', ') || 'none'}`);
      expect(bad).toEqual([]);
    });
  }

  test('NF-07 Page load time', { tag: '@performance' }, async ({ page }) => {
    const t0 = Date.now();
    await page.goto('/app/home');
    await expect(page.getByRole('button', { name: 'Ask anything' })).toBeVisible();
    const ms = Date.now() - t0;
    const nav = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
      return n ? Math.round(n.domContentLoadedEventEnd) : null;
    });
    note(`Home usable after ${(ms / 1000).toFixed(1)} s (DOM ready ${nav} ms)`);
    expect(ms).toBeLessThanOrEqual(3000);
  });

  test('NF-10 No sensitive data in URLs', { tag: '@security' }, async ({ slice, page }) => {
    const urls: string[] = [];
    page.on('framenavigated', (f) => f === page.mainFrame() && urls.push(f.url()));
    for (const tile of MAIN) await slice.openTile(tile);
    await slice.openSettings('Business profile');
    urls.push(page.url());
    const bad = urls.filter((u) => /\d{10,}|%2B\d{6,}|@|token=|code=|otp=|session=/i.test(u));
    note(`${new Set(urls).size} URLs checked`);
    expect(bad).toEqual([]);
  });

  test('NF-11 HTTPS everywhere', { tag: '@security' }, async ({ slice, page }) => {
    const plain: string[] = [];
    page.on('request', (r) => r.url().startsWith('http://') && plain.push(r.url()));
    for (const tile of MAIN) await slice.openTile(tile);
    expect(page.url()).toMatch(/^https:/);
    expect(plain).toEqual([]);
  });

  test('NF-13 Data sync labels', async ({ slice }) => {
    await slice.openTile('Deposits');
    const dep = ((await slice.text()).match(/Synced [^\n]+/) || [''])[0];
    await slice.openTile('POS Analytics');
    const t = await slice.text();
    const pos = (t.match(/Synced [^\n]+/) || [''])[0];
    const last = (t.match(/LAST SYNCED\s*\n([^\n]+)\n([^\n]+)/) || ['', '', ''])
      .slice(1)
      .join(' ');
    note(`Deposits "${dep}"; POS "${pos}"; LAST SYNCED ${last}`);
    expect(dep).not.toBe('');
    expect(pos).not.toBe('');
    expect(last.trim()).not.toBe('');
  });

  test('SES-03 Session survives reload', { tag: '@smoke' }, async ({ slice, page }) => {
    await page.reload();
    await expect(slice.askAnything()).toBeVisible({ timeout: 45_000 });
    expect(await slice.currentMerchant()).toBe(P.name);
  });

  // ---------- added 21-Nov ----------
  test('NF-14 Dark mode renders readably', { tag: '@ui' }, async ({ slice, page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    const unreadable: string[] = [];
    for (const tile of [null, 'POS Analytics', 'Voice Assistant'] as (Tile | null)[]) {
      if (tile) await slice.openTile(tile);
      else await slice.home();
      const low = await page.evaluate(() => {
        const lum = (c: string) => {
          const m = c.match(/\d+(\.\d+)?/g);
          if (!m) return 1;
          const [r, g, b] = m.slice(0, 3).map((x) => +x / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const bgOf = (el: Element | null): string => {
          while (el) {
            const c = getComputedStyle(el).backgroundColor;
            if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c;
            el = el.parentElement;
          }
          return getComputedStyle(document.body).backgroundColor || 'rgb(255,255,255)';
        };
        let bad = 0;
        let total = 0;
        document.querySelectorAll('p, span, h1, h2, h3, button, a, li').forEach((el) => {
          if (!(el as HTMLElement).innerText?.trim() || el.children.length) return;
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return;
          total++;
          const l1 = lum(getComputedStyle(el).color), l2 = lum(bgOf(el));
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          if (ratio < 3) bad++;
        });
        return { bad, total };
      });
      if (low.total && low.bad / low.total > 0.1) unreadable.push(`${tile ?? 'Home'} (${low.bad}/${low.total} low-contrast texts)`);
    }
    note(unreadable.join(', ') || 'Readable on Home, POS, Voice');
    expect(unreadable).toEqual([]);
  });

  test('NF-15 No console errors on main screens', { tag: '@reliability' }, async ({ slice, page }) => {
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 160)));
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 160)));
    for (const tile of MAIN) await slice.openTile(tile);
    note(errors.length ? errors.slice(0, 5).join(' | ') : 'No errors');
    expect(errors).toEqual([]);
  });

  test('NF-16 Deep link to a module survives reload', async ({ page }) => {
    await page.goto('/app/stats');
    await expect(page).toHaveURL(/\/app\/stats$/);
    await expect(page.getByText(/NET SALES/i).first()).toBeVisible({ timeout: 45_000 });
  });

  test('NF-17 Unknown page address is handled', { tag: '@negative' }, async ({ page }) => {
    await page.goto('/app/no-such-page');
    await page.waitForTimeout(4000);
    const t = await page.locator('body').innerText();
    const ok = /\/app\/home$/.test(page.url()) || /not found|doesn.t exist|404|go home/i.test(t);
    note(`Ended on ${new URL(page.url()).pathname}`);
    expect(ok).toBe(true);
  });

  test('NF-18 Browser Back works between screens', async ({ slice, page }) => {
    await slice.openTile('Deposits');
    await slice.backToHome();
    await slice.openTile('POS Analytics');
    await page.goBack();
    await page.waitForTimeout(2500);
    note(`Back from POS went to ${new URL(page.url()).pathname}`);
    expect(new URL(page.url()).pathname).toMatch(/\/app\/home$/);
  });

  test('NF-19 Buttons have accessible names', { tag: '@a11y' }, async ({ slice, page }) => {
    const unnamed: string[] = [];
    for (const tile of [null, ...MAIN] as (Tile | null)[]) {
      if (tile) await slice.openTile(tile);
      else await slice.home();
      const n = await page.locator('button, a[href], [role=button]').evaluateAll((els) =>
        els.filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width && r.height && !(e as HTMLElement).innerText?.trim() && !e.getAttribute('aria-label') && !e.getAttribute('title') && !e.getAttribute('aria-labelledby');
        }).length,
      );
      if (n) unnamed.push(`${tile ?? 'Home'}: ${n}`);
    }
    note(unnamed.join(', ') || 'All buttons named');
    expect(unnamed).toEqual([]);
  });

  test('NF-20 Images have alt text', { tag: '@a11y' }, async ({ slice, page }) => {
    const missing: string[] = [];
    for (const tile of [null, ...MAIN] as (Tile | null)[]) {
      if (tile) await slice.openTile(tile);
      else await slice.home();
      const n = await page.locator('img').evaluateAll((els) => els.filter((e) => !e.hasAttribute('alt')).length);
      if (n) missing.push(`${tile ?? 'Home'}: ${n}`);
    }
    note(missing.join(', ') || 'All images have alt');
    expect(missing).toEqual([]);
  });

  test('NF-21 Page title is set', { tag: '@a11y' }, async ({ page }) => {
    const title = await page.title();
    note(`Title: "${title}"`);
    expect(title.trim().length).toBeGreaterThan(3);
    expect(title).not.toMatch(/^(React App|Vite|localhost|Document)$/i);
  });
});


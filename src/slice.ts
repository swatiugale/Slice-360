import { expect, Locator, Page, test } from '@playwright/test';
import { escapeRe } from './utils';

/**
 * Buttons the suite must never press: they change data, send something, download a file,
 * cost money or end the session. tap() refuses them so every test stays read-only.
 */
export const FORBIDDEN = new RegExp(
  '^\\s*(' +
    [
      'Export', 'Sync', 'Sync now', 'Sign out', 'Disconnect', 'Connect.*', 'Invite team member', 'Mark all read',
      'Make a request', 'Show me my offer', 'Add another.*', 'Edit assistant', 'Test assistant', 'Book.*call',
      '✎ Edit address', 'Edit address', 'Replay the guided tour', 'Debug mode', 'Refresh', 'Accept.*', 'Delete.*',
      'Save.*', 'Send.*', 'Submit.*', 'Apply.*now', 'Push on this device', 'Failed payments', 'Weekly digest',
      'Voice agent needs you', 'Team sign-ins', 'Light', 'Dark', 'System', 'English', 'Español', 'Sound on',
      'Sound off', 'Haptics on', 'Haptics off', 'Talk to Slice', 'Edit', 'Check forwarding',
    ].join('|') +
    ')\\s*$',
  'i',
);

export const TILES = {
  Support: '/app/support',
  Deposits: '/app/batches',
  'POS Analytics': '/app/stats',
  'Voice Assistant': '/app/voice',
  Website: '/app/site',
  Capital: '/app/capital',
} as const;
export type Tile = keyof typeof TILES;

/** Page object for the Slice OS merchant app. */
export class Slice {
  /** Non-GET requests seen during the test (attached to the report as evidence that nothing was changed). */
  readonly writes: string[] = [];

  constructor(readonly page: Page) {
    page.on('request', (r) => {
      if (!['GET', 'HEAD', 'OPTIONS'].includes(r.method())) this.writes.push(`${r.method()} ${r.url().split('?')[0]}`);
    });
  }

  // ---------- generic ----------
  async text(): Promise<string> {
    return this.page.locator('body').innerText();
  }

  btn(name: string | RegExp, exact = false): Locator {
    return this.page.getByRole('button', { name, exact });
  }

  /** Click, but refuse anything on the FORBIDDEN list. */
  async tap(target: Locator | string, opts: { exact?: boolean } = {}) {
    const loc = typeof target === 'string' ? this.btn(target, opts.exact ?? true).first() : target;
    const label = ((await loc.getAttribute('aria-label')) || (await loc.innerText()).trim()).replace(/\s+/g, ' ');
    if (FORBIDDEN.test(label)) throw new Error(`Read-only guard: refused to press "${label}"`);
    await loc.click();
  }

  async wait(ms: number) {
    await this.page.waitForTimeout(ms);
  }

  // ---------- home & merchant ----------
  bell = () => this.page.getByRole('button', { name: /^Notifications/ });
  settingsBtn = () => this.page.getByRole('button', { name: 'Settings', exact: true });
  menuBtn = () => this.page.getByRole('button', { name: 'Menu', exact: true });
  askAnything = () => this.page.getByRole('button', { name: 'Ask anything' });
  merchantBtn = () => this.page.locator('button[aria-haspopup="listbox"]').first();

  async home() {
    if (!this.page.url().includes('/app/home')) await this.page.goto('/app/home');
    // close a chat or a sheet that may still be open
    for (let i = 0; i < 4; i++) {
      if (await this.chatInput().isVisible().catch(() => false)) {
        await this.page.getByRole('button', { name: 'Back', exact: true }).click();
      } else if (await this.page.getByRole('dialog').first().isVisible().catch(() => false)) {
        await this.page.keyboard.press('Escape');
      } else break;
      await this.wait(700);
    }
    if (!(await this.askAnything().isVisible().catch(() => false))) await this.page.goto('/app/home');
    await expect(this.askAnything()).toBeVisible({ timeout: 45_000 });
    await this.dismissPrompts();
  }

  /** Close "install app" / tour prompts that can cover the screen. */
  async dismissPrompts() {
    for (const name of ['Later', 'Not now', 'Skip', 'Skip tour']) {
      const b = this.page.getByRole('button', { name, exact: true });
      if (await b.isVisible().catch(() => false)) await b.click().catch(() => {});
    }
  }

  async currentMerchant(): Promise<string> {
    return ((await this.merchantBtn().getAttribute('aria-label')) || (await this.merchantBtn().innerText())).trim();
  }

  async merchantList(): Promise<string[]> {
    await this.merchantBtn().click();
    const lb = this.page.getByRole('listbox', { name: 'Switch merchant' });
    await expect(lb).toBeVisible();
    const names = (await lb.getByRole('option').allInnerTexts()).map((s) => s.trim());
    await this.merchantBtn().click();
    return names;
  }

  async switchMerchant(name: string) {
    await this.home();
    if ((await this.currentMerchant()) === name) return;
    await this.merchantBtn().click();
    const lb = this.page.getByRole('listbox', { name: 'Switch merchant' });
    await expect(lb).toBeVisible();
    const opt = lb.getByRole('option').filter({ hasText: new RegExp('^\\s*' + escapeRe(name) + '\\s*$') });
    if ((await opt.count()) === 0) {
      await this.merchantBtn().click();
      test.skip(true, `Merchant "${name}" is not in this account's switcher`);
    }
    await opt.first().getByRole('button').first().click();
    await expect.poll(() => this.currentMerchant(), { timeout: 30_000 }).toBe(name);
    await this.wait(2500); // data for the new merchant
  }

  async openTile(tile: Tile) {
    await this.home();
    await this.page.getByRole('button', { name: tile, exact: true }).click();
    await expect(this.page).toHaveURL(new RegExp(TILES[tile] + '$'));
    await this.wait(2500);
  }

  async backToHome() {
    const b = this.page.getByRole('button', { name: 'Slice AI', exact: true });
    if (await b.isVisible().catch(() => false)) await b.click();
    await expect(this.page).toHaveURL(/\/app\/home$/);
  }

  // ---------- quick-jump grid ----------
  async openGrid(): Promise<Locator> {
    await this.home();
    await this.menuBtn().click();
    const dlg = this.page.getByRole('dialog', { name: 'Menu' });
    await expect(dlg).toBeVisible();
    await expect.poll(async () => !/Loading…/.test(await dlg.innerText()), { timeout: 20_000 }).toBe(true);
    return dlg;
  }

  /** Status line under a quick-jump item, e.g. "1 open case" */
  async gridStatus(item: Tile): Promise<string> {
    const dlg = await this.openGrid();
    const txt = await dlg.innerText();
    const line = txt.match(new RegExp(escapeRe(item) + '\\n([^\\n]+)'));
    await this.page.keyboard.press('Escape');
    return line && !Object.keys(TILES).includes(line[1].trim()) ? line[1].trim() : '';
  }

  // ---------- notifications ----------
  async openNotifications(): Promise<Locator> {
    await this.home();
    await this.bell().click();
    const dlg = this.page.getByRole('dialog', { name: 'Notifications' });
    await expect(dlg).toBeVisible();
    return dlg;
  }

  // ---------- settings ----------
  async openSettings(item?: string) {
    await this.home();
    await this.settingsBtn().click();
    await expect(this.page.getByText('Sign out', { exact: true })).toBeVisible();
    if (item) {
      await this.tap(this.page.getByRole('button', { name: new RegExp('^' + escapeRe(item) + '(\\s|$)') }).first());
      await expect(this.page.getByText(item, { exact: true }).first()).toBeVisible();
      await this.wait(1500);
    }
  }

  // ---------- voice assistant ----------
  async voiceTab(tab: 'Overview' | 'Conversations' | 'Follow-ups' | 'Knowledge') {
    if (!/\/app\/voice$/.test(this.page.url())) await this.openTile('Voice Assistant');
    const b = tab === 'Follow-ups'
      ? this.page.getByRole('button', { name: /^(\d+\+? )?Follow-ups$|^Follow-ups,/ }).last()
      : this.page.getByRole('button', { name: tab, exact: true });
    await b.click();
    await this.wait(3500);
  }

  /** Overview metric value, e.g. metric("TOTAL CALLS") → "1431" */
  async metric(label: string): Promise<string> {
    const t = await this.text();
    const m = t.match(new RegExp(escapeRe(label) + '\\s*\\n\\s*([^\\n]+)'));
    return m ? m[1].trim() : '';
  }

  // ---------- date range presets (Deposits / POS) ----------
  async choosePreset(preset: string) {
    const direct = this.page.getByRole('button', { name: preset, exact: true });
    if (['Today', 'This week', 'This month'].includes(preset) || (await direct.isVisible().catch(() => false))) {
      await direct.first().click();
    } else {
      await this.page.getByRole('button', { name: /Change range|More ranges/ }).first().click();
      await this.wait(800);
      const dlg = this.page.getByRole('dialog').last();
      const scope = (await dlg.isVisible().catch(() => false)) ? dlg : this.page;
      await scope.getByRole('button', { name: new RegExp('^' + escapeRe(preset)) }).last().click();
    }
    await this.wait(3500);
  }

  /** Range shown under the preset buttons, e.g. "Nov 23 – 29" */
  async headerRange(): Promise<string> {
    const t = await this.text();
    const m = t.match(/\n([A-Z][a-z]{2} \d{1,2}(?:\s*–\s*(?:[A-Z][a-z]{2} )?\d{1,2})?)\n/);
    return m ? m[1] : '';
  }

  /** Bars of the chart: [{label:"Mon, Nov 23", amount:5845.78, count:1}] from their accessible names */
  async bars(): Promise<{ label: string; amount: number; count: number | null; name: string }[]> {
    const names = await this.page.getByRole('button', { name: /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), [A-Z][a-z]{2} \d+/ }).evaluateAll(
      (els) => els.map((e) => e.getAttribute('aria-label') || ''),
    );
    return names.map((n) => {
      const m = n.match(/^([^:]+):\s*\$([\d,]+\.\d{2})(?:,\s*(\d+|no) deposits?)?/);
      return {
        name: n,
        label: m ? m[1].replace(/ · Today/, '') : n,
        amount: m ? parseFloat(m[2].replace(/,/g, '')) : NaN,
        count: m && m[3] ? (m[3] === 'no' ? 0 : +m[3]) : null,
      };
    });
  }

  // ---------- Slice AI chat ----------
  async openChat() {
    await this.home();
    await this.askAnything().click();
    await expect(this.page.getByRole('textbox', { name: 'Ask Slice' })).toBeVisible();
  }

  chatInput = () => this.page.getByRole('textbox', { name: 'Ask Slice' });

  /** Send a question and wait for the answer to stop changing. */
  async ask(question: string, maxWaitMs = 45_000): Promise<{ answer: string; firstWordsMs: number | null }> {
    const start = Date.now();
    await this.chatInput().fill(question);
    await this.chatInput().press('Enter');
    let first: number | null = null;
    let last = '';
    let stableSince = 0;
    while (Date.now() - start < maxWaitMs) {
      await this.wait(400);
      const seg = this.segmentAfter(await this.text(), question);
      if (seg.length > 15 && first === null) first = Date.now() - start;
      if (seg === last && seg.length > 15) {
        if (!stableSince) stableSince = Date.now();
        else if (Date.now() - stableSince > 2500) break;
      } else stableSince = 0;
      last = seg;
    }
    return { answer: last, firstWordsMs: first };
  }

  segmentAfter(text: string, question: string): string {
    const q = question.trim();
    const key = q.length > 80 ? q.slice(-60) : q; // long questions may wrap; match their end
    const i = text.lastIndexOf(key);
    if (i < 0) return '';
    let s = text.slice(i + key.length);
    const cut = s.search(/\n(How's my website\?|Ask anything|Ask Slice…)\n?/);
    if (cut > 0) s = s.slice(0, cut);
    return s.trim();
  }
}

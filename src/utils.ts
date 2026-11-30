/** Small parsing / date helpers shared by the specs. */

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "$1,234.56" / "1.2k" / "−$5" → number */
export function money(s: string | undefined | null): number {
  if (!s) return NaN;
  const t = s.replace(/[−–]/g, '-').replace(/[$,\s]/g, '');
  const m = t.match(/-?\d+(\.\d+)?k?/i);
  if (!m) return NaN;
  const n = parseFloat(m[0]);
  return /k$/i.test(m[0]) ? n * 1000 : n;
}

export function int(s: string | undefined | null): number {
  if (!s) return NaN;
  const m = s.replace(/,/g, '').match(/-?\d+/);
  return m ? parseInt(m[0], 10) : NaN;
}

export function pct(s: string | undefined | null): number {
  if (!s) return NaN;
  const m = s.replace(/[−–]/g, '-').match(/-?\d+(\.\d+)?(?=\s*%)/);
  return m ? parseFloat(m[0]) : NaN;
}

export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const near = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

/** Text after `label` up to the next line break, e.g. after("TOTAL CALLS") */
export function after(text: string, label: string | RegExp, lines = 1): string {
  const re = typeof label === 'string' ? new RegExp(escapeRe(label) + '\\s*\\n') : new RegExp(label.source + '\\s*\\n');
  const m = text.match(re);
  if (!m || m.index === undefined) return '';
  return text.slice(m.index + m[0].length).split('\n').filter((l) => l.trim() !== '').slice(0, lines).join('\n').trim();
}

/** Section of text that starts at `start` and is at most `len` characters long */
export function section(text: string, start: string, len = 1500): string {
  const i = text.indexOf(start);
  return i < 0 ? '' : text.slice(i, i + len);
}

export function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Today's date (y, m 0-11, d, weekday 0=Sun, hour) in a time zone */
export function zonedNow(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23', weekday: 'short',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { y: +get('year'), m: +get('month') - 1, d: +get('day'), wd, hour: +get('hour') };
}

export type DayRange = { from: Date; to: Date };
const D = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const addDays = (dt: Date, n: number) => new Date(dt.getTime() + n * 86_400_000);

/** Expected calendar range for each date preset, in the merchant's time zone (weeks run Monday–Sunday). */
export function presetRange(preset: string, timeZone: string): DayRange | null {
  const n = zonedNow(timeZone);
  const today = D(n.y, n.m, n.d);
  const monday = addDays(today, -((n.wd + 6) % 7));
  switch (preset) {
    case 'Today': return { from: today, to: today };
    case 'This week': return { from: monday, to: addDays(monday, 6) };
    case 'This month': return { from: D(n.y, n.m, 1), to: D(n.y, n.m + 1, 0) };
    case 'Last week': return { from: addDays(monday, -7), to: addDays(monday, -1) };
    case 'Last month': return { from: D(n.y, n.m - 1, 1), to: D(n.y, n.m, 0) };
    case 'Last 3 months': return { from: D(n.y, n.m - 2, 1), to: D(n.y, n.m + 1, 0) };
    case 'This year': return { from: D(n.y, 0, 1), to: D(n.y, 11, 31) };
    default: return null;
  }
}

/** Parses "Nov 23 – 29", "Oct 1 – 31", "Sep 1 – Nov 30", "Nov 30", "Jan 1 – Nov 30" (year assumed current). */
export function parseRange(label: string, year = new Date().getUTCFullYear()): DayRange | null {
  const m = label.match(/([A-Z][a-z]{2}) (\d{1,2})(?:\s*[–-]\s*(?:([A-Z][a-z]{2}) )?(\d{1,2}))?/);
  if (!m) return null;
  const m1 = MONTHS.indexOf(m[1]);
  const m2 = m[3] ? MONTHS.indexOf(m[3]) : m1;
  const from = D(year, m1, +m[2]);
  const to = m[4] ? D(m2 < m1 ? year + 1 : year, m2, +m[4]) : from;
  return { from, to };
}

export const days = (r: DayRange) => Math.round((r.to.getTime() - r.from.getTime()) / 86_400_000) + 1;
export const sameDay = (a: Date, b: Date) => a.getTime() === b.getTime();
export const fmt = (d: Date) => `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;

/** Greeting word the app should use at a given hour */
export const partOfDay = (h: number) => (h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening');

/** Readers for figures on the Deposits, POS Analytics and Voice Assistant screens. */
import type { Slice } from './slice';
import { int, money, pct, section } from './utils';

// ---------- Deposits ----------
export async function depositRows(slice: Slice) {
  const t = await slice.text();
  const i = t.indexOf('All deposits');
  if (i < 0) return [];
  const list = t.slice(i);
  return [...list.matchAll(/\n([A-Z][a-z]{2} \d{1,2})\n(BR-\d+)\n(\$[\d,]+\.\d{2})/g)].map((m) => ({ date: m[1], batch: m[2], amount: money(m[3]) }));
}

export async function totalDeposited(slice: Slice) {
  return money(((await slice.text()).match(/TOTAL DEPOSITED[\s\S]{0,80}?(\$[\d,]+\.\d{2})/) || [])[1]);
}

/** "5 deposits · Nov 23 – 29" */
export async function depositCountLine(slice: Slice) {
  const m = (await slice.text()).match(/(\d+) deposits? · ([^\n]+)/);
  return m ? { count: +m[1], range: m[2].trim() } : null;
}

// ---------- POS ----------
export async function posFigures(slice: Slice) {
  const t = await slice.text();
  const paid = t.match(/Paid orders\s*\n([\d,]+)\n([^\n]+)\n?([^\n]*)/);
  const split = paid?.[2] ?? '';
  const refunds = t.match(/Refunds\s*\n([\d,]+)\n([^\n]+)/);
  const voids = t.match(/Voids\s*\n([\d,]+)\n([^\n]+)/);
  const best = t.match(/Your best day\s*\n+([A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}) · (\$[\d,]+\.\d{2})\s*\n([\d.]+)× your daily average/);
  const header = t.match(/([\d,]+) paid orders · (\$[\d,]+\.\d{2}) collected/);
  return {
    net: money((t.match(/NET SALES[\s\S]{0,60}?(\$[\d,]+\.\d{2})/) || [])[1]),
    dailyAverage: money((t.match(/Daily average (\$[\d,]+\.\d{2})/) || [])[1]),
    paidOrders: int(paid?.[1]),
    card: int((split.match(/([\d,]+) card/) || [])[1]),
    cash: int((split.match(/([\d,]+) cash/) || [])[1]),
    other: int((split.match(/([\d,]+) other/) || [])[1]) || 0,
    perDay: int((t.match(/about ([\d,]+) a day/) || [])[1]),
    collectedKey: money((t.match(/Amount collected\s*\n(\$[\d,]+\.\d{2})/) || [])[1]),
    headerOrders: int(header?.[1]),
    headerCollected: money(header?.[2]),
    refunds: int(refunds?.[1]),
    refundPct: pct(refunds?.[2]),
    refundBase: /of orders/.test(refunds?.[2] ?? '') ? 'orders' : 'sales',
    voids: int(voids?.[1]),
    voidPct: pct(voids?.[2]),
    best: best ? { label: best[1], amount: money(best[2]), times: parseFloat(best[3]) } : null,
    noSales: (() => { const m = t.match(/Days with no sales\s*\n+(\d+) of (\d+) days/); return m ? { empty: +m[1], of: +m[2] } : null; })(),
    text: t,
  };
}

// ---------- Voice Assistant ----------
export async function readiness(slice: Slice) {
  const t = await slice.text();
  const toFix = t.match(/(\d+) things? to fix/);
  const items = [...t.matchAll(/\n(Opening hours|Address|Menu|Questions & answers|Business type|Call forwarding|Appointments|Reservations|[A-Z][a-z]+ reservations)\n(Ready|Check|Missing|Not connected|Off|Needs[^\n]*)\n([^\n]*)/g)].map((m) => ({
    item: m[1], status: m[2], detail: m[3],
  }));
  return { toFix: toFix ? +toFix[1] : 0, allSet: /All set|ready to take calls/i.test(t) && !toFix, items, text: t };
}

// ---------- Store locations ----------
export async function storeLocations(slice: Slice) {
  await slice.voiceTab('Knowledge');
  await slice.page.getByRole('button', { name: /^Store locations/ }).click();
  await slice.wait(4000);
  return slice.text();
}

/** "WEEKLY HOURS MON 9:00 am – 5:00 pm TUE Closed …" → { MON: '9:00 am – 5:00 pm', … } */
export function weeklyHours(t: string) {
  const s = section(t, 'WEEKLY HOURS', 400);
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/\b(MON|TUE|WED|THU|FRI|SAT|SUN)\b\s*\n?\s*([^\n]+?)(?=\n|$)/g)) out[m[1]] = m[2].trim();
  return out;
}


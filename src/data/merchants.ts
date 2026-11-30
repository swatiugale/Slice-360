/**
 * Merchants the suite runs on. Names must match the merchant switcher exactly.
 * Only `name` and `timeZone` are required; checks that need an optional value are
 * skipped (reported as "Not run") when it is missing.
 */
export type BusinessType = 'restaurant' | 'salon' | 'retail' | 'auto' | 'other';

export interface Merchant {
  name: string;
  type: BusinessType;
  /** IANA time zone of the business – used for greeting and date-range checks */
  timeZone: string;
  /** City line under the merchant name in the header, e.g. "ELIZABETH, NJ" */
  city?: string;
}

export const MERCHANT_CATALOG: Merchant[] = [
  { name: "Eli's Pizza Pasta Ristorante", type: 'restaurant', timeZone: 'America/New_York', city: 'ELIZABETH, NJ' },
  { name: 'New Beginnings Hair Nail (Discount)', type: 'salon', timeZone: 'America/New_York' },
  { name: "Spencer's Pizza", type: 'restaurant', timeZone: 'America/New_York' },
  { name: 'EZ Wireless Communication (TOB)', type: 'other', timeZone: 'America/New_York' },
  { name: 'RAMA COCO AFRICAN HAIR BRAIDING SALON', type: 'salon', timeZone: 'America/New_York' },
];

export function merchantByName(name: string): Merchant {
  const m = MERCHANT_CATALOG.find((x) => x.name === name);
  return m ?? { name, type: 'other', timeZone: 'America/New_York' };
}

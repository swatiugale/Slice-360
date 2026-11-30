import * as dotenv from 'dotenv';
import { MERCHANT_CATALOG, merchantByName, Merchant } from './data/merchants';

dotenv.config();

const list = (v?: string) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

export const ENV = {
  baseURL: process.env.BASE_URL || 'https://d2u592m1nghqut.cloudfront.net',
  userFirstName: process.env.USER_FIRST_NAME || 'Swati',
  primary: merchantByName(process.env.PRIMARY_MERCHANT || MERCHANT_CATALOG[0].name),
  second: merchantByName(process.env.SECOND_MERCHANT || MERCHANT_CATALOG[1].name),
  merchants: (list(process.env.MERCHANTS).length
    ? list(process.env.MERCHANTS).map(merchantByName)
    : MERCHANT_CATALOG.slice(0, 3)) as Merchant[],
  loginTimeoutMs: Number(process.env.LOGIN_TIMEOUT_MIN || 5) * 60_000,
  aiTargetMs: Number(process.env.AI_FIRST_WORDS_TARGET_MS || 3000),
};

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const COUNTRY_META: Record<string, { mcc: string; mnc: string; lg: string; lc: string }>;
export const OPERATOR_NAMES: Record<string, string>;
export const NANP_COUNTRIES: Array<Record<string, any>>;
export function parsePhone(phoneNumber: string | number): { cc: string; national: string };
export function sharedCodeMeta(cc: string, phoneNumber?: string | number): { mcc: string; mnc: string; lg: string; lc: string } | null;
export function getCountryMeta(cc: string, opts?: Record<string, any>): { mcc: string; mnc: string; lg: string; lc: string };

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function decodeFields(buf: Buffer): Map<number, any[]>;
export function fetchAnonymousAuth(opts?: { fetchImpl?: typeof fetch; retryDelayMs?: number }): Promise<Record<string, any>>;
export function buildFdfeHeaders(auth: Record<string, any>): Record<string, string>;
export function fetchVersion(packageName: string, headers: Record<string, string>, fetchImpl?: typeof fetch): Promise<{ versionCode: number; versionName: string }>;
export function acquire(packageName: string, versionCode: number, headers: Record<string, string>, fetchImpl?: typeof fetch): Promise<void>;
export function fetchDelivery(packageName: string, versionCode: number, headers: Record<string, string>, fetchImpl?: typeof fetch): Promise<{ baseUrl: string; splits: Array<{ name: string; url: string }>; cookies: Record<string, string> }>;
export function pickAbiSplit(splits: Array<{ name: string; url: string }>): { name: string; url: string } | null;
export function downloadApk(opts?: Record<string, any>): Promise<{ packageName: string; versionCode: number; versionName: string; base: Buffer; splits: Array<{ name: string; data: Buffer }> }>;
export function fetchPlayVersion(business?: boolean, opts?: Record<string, any>): Promise<{ versionCode: number; versionName: string }>;
export function downloadAndroidMaterial(opts?: Record<string, any>): Promise<Record<string, any>>;
export const AURORA_DISPENSER_URL: string;
export { PERSONAL_PACKAGE } from './android-apk.js';

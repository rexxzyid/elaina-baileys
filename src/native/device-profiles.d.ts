/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export * from './device-profiles-data.js';
export function platformForOs(os: string, business?: boolean): number;
export function isBusinessPlatform(platform: number): boolean;
export function resetAutoDevice(): void;
export function firstApiLevelFor(device: Record<string, any>): string;
export function getDeviceProfile(env?: Record<string, string | undefined>): Record<string, any>;
export function resolveDeviceProfile(device?: string | Record<string, any> | null, env?: Record<string, string | undefined>): Record<string, any>;
export function withFirmware<T extends Record<string, any>>(device: T): T;
export function yearClassFromRam(ramGiB: string | number): number;
export function memClassFromRam(ramGiB: string | number): number;

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function supportsNativePush(device?: Record<string, any> | null): boolean;
export function getPushToken(store: Record<string, any>, device: Record<string, any>): Promise<string | null>;
export function receivePushCode(store: Record<string, any>, device: Record<string, any>, opts?: Record<string, any>): Promise<string | null>;
export function isNativePushEnabled(device?: Record<string, any> | null): boolean;

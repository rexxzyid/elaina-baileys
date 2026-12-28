/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const MCS_HOST: string;
export const MCS_PORT: number;
export const MCS_VERSION: number;
export const PUSH_CODE_APP_DATA_KEY: string;
export function encodeVarint(value: number | bigint): Buffer;
export function pbDecode(buf: Buffer): Record<number, any>;
export function buildLoginRequest(session: { androidId: string; securityToken: string; persistentIds?: string[] }): Buffer;
export function frame(tag: number, payload: Buffer): Buffer;
export function extractCode(payload: Buffer, persistentIds: string[]): string | null;
export function receiveFcmPushCode(session: { androidId: string; securityToken: string; persistentIds?: string[] }, opts?: { timeoutMs?: number; onReady?: () => void; signal?: AbortSignal }): Promise<string | null>;

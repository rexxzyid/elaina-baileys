/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const FCM_CONFIG: Record<string, any>;
export const REGISTER3_MAX_ATTEMPTS: number;
export function encodeCheckinRequest(): Buffer;
export function decodeCheckinResponse(buf: Buffer): { androidId: bigint | null; securityToken: bigint | null };
export function checkin(opts?: Record<string, any>): Promise<{ androidId: string; securityToken: string }>;
export function generateFid(): string;
export function parseDurationSeconds(text: string): number;
export function fisInstall(config: Record<string, any>, existingFid?: string, opts?: Record<string, any>): Promise<{ fid: string; authToken: string; refreshToken: string; expiresAt: number }>;
export function buildRegister3Body(config: Record<string, any>, session: Record<string, any>): Buffer;
export function register3Once(config: Record<string, any>, session: Record<string, any>, opts?: Record<string, any>): Promise<Record<string, any>>;
export function isFcmEnabled(): boolean;
export function getFcmPushToken(store: Record<string, any>, device?: Record<string, any>, options?: Record<string, any>): Promise<string | null>;
export function receiveFcmCode(store: Record<string, any>, device?: Record<string, any>, opts?: Record<string, any>): Promise<string | null>;

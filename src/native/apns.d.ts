/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const APNS_CONFIG: Record<string, { topics: string[] }>;
export function generateCsr(keyPair: Record<string, any>): Buffer;
export function newKeyPair(): { privateKey: any; publicKey: any; privateKeyDer: Buffer; publicKeyDer: Buffer };
export function buildActivationInfo(csr: Buffer): string;
export function buildActivationBody(activationInfo: string): string;
export function parseActivationResponse(responseBody: Buffer | string): Buffer;
export function activate(): Promise<{ privateKeyDer: Buffer; publicKeyDer: Buffer; deviceCertificate: Buffer }>;
export function encodeSession(session: Record<string, any>): Record<string, any>;
export function decodeSession(saved: Record<string, any> | null | undefined): Record<string, any> | null;
export function configFor(device?: Record<string, any>): { topics: string[] };
export function cachedApnsToken(store: Record<string, any>, topic: string): string | null;
export function ensureApnsSession(store: Record<string, any>): Promise<Record<string, any>>;
export function isApnsEnabled(): boolean;
export function getApnsPushToken(store: Record<string, any>, device?: Record<string, any>): Promise<string | null>;
export function receiveApnsCode(store: Record<string, any>, device?: Record<string, any>, opts?: Record<string, any>): Promise<string | null>;

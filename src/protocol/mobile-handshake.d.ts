/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { proto } from '../../WAProto/index.js';

export const NOISE_MOBILE_HEADER: Buffer;
export function parseAppVersion(version?: string): { primary: number; secondary: number; tertiary: number; quaternary: number };
export function encodeBase64UrlCompact(value?: Buffer | Uint8Array | string | null): string | undefined;
export function buildMobileUserAgent(input: {
    device?: Record<string, any>;
    version?: string;
    meta?: { mcc?: string; mnc?: string; lg?: string; lc?: string };
    deviceId?: Buffer | Uint8Array | string;
    phoneId?: string;
    codename?: string;
}): proto.ClientPayload.IUserAgent;
export function buildMobileClientPayload(input: {
    phoneNumber: string | number;
    device?: Record<string, any>;
    version?: string;
    meta?: { mcc?: string; mnc?: string; lg?: string; lc?: string };
    pushName?: string;
    registered?: boolean;
    reconnect?: boolean;
    connectionLc?: number;
    connectAttemptCount?: number;
    deviceId?: Buffer | Uint8Array | string;
    phoneId?: string;
    codename?: string;
    sessionId?: number;
    androidUnknownReason?: boolean;
}): proto.ClientPayload;
export function encodeHandshakeClientHello(ephemeral: Uint8Array): Uint8Array;
export function encodeHandshakeClientFinish(staticEnc: Uint8Array, payloadEnc: Uint8Array): Uint8Array;
export function decodeHandshakeMessage(buffer: Uint8Array): { serverHello?: { ephemeral?: Uint8Array | null; static?: Uint8Array | null; payload?: Uint8Array | null }; handshake: proto.HandshakeMessage };

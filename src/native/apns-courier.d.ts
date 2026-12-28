/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const DEFAULT_BAG: { hostCount: number; hostname: string };
export const TAG: Record<string, number>;
export const F_NOTIFICATION_TOPIC: number;
export const F_NOTIFICATION_PAYLOAD: number;
export const F_NOTIFICATION_ID: number;
export function encodeFrame(tag: number, fields: Array<[number, Buffer | Uint8Array | null | undefined]>): Buffer;
export function decodeFields(payload: Buffer): Map<number, Buffer[]>;
export function first(fields: Map<number, Buffer[]>, id: number): Buffer | null;
export function parseBag(body: Buffer): { hostCount: number; hostname: string };
export function bagUrls(): string[];
export function fetchBag(): Promise<{ hostCount: number; hostname: string }>;
export function topicHash(topic: string): Buffer;
export function createNonce(): Buffer;
export function certificateDer(certificate: Buffer | string): Buffer;
export function isApplePeer(issuer: any): boolean;
export function describeIssuer(issuer: any): string;
export class ApnsCourierConnection {
    constructor(session: Record<string, any>, opts?: Record<string, any>);
    deviceToken: Buffer | null;
    tokenReissued: boolean;
    connect(): Promise<this>;
    close(): void;
    requestToken(topic: string): Promise<string>;
}
export function extractRegCode(packet: { fields: Map<number, Buffer[]> }): string | null;

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const HANDOFF_INFO: string;
export const ENCRYPTION_INFO: string;
export const HANDOFF_TTL_MS: number;
export function readFields(buf: Buffer | Uint8Array): Record<number, any>;
export function encodeCompanionEphemeralIdentity(o: { publicKey: Buffer | Uint8Array; deviceType?: number; ref: string }): Buffer;
export function encodeProloguePayload(identity: Buffer, commitmentHash: Buffer): Buffer;
export function decodePrimaryEphemeralIdentity(buf: Buffer | Uint8Array): { publicKey: Buffer; nonce: Buffer };
export function encodePairingRequest(o: { companionPublicKey: Buffer | Uint8Array; companionIdentityKey: Buffer | Uint8Array; advSecret: Buffer | Uint8Array }): Buffer;
export function encodeEncryptedPairingRequest(encryptedPayload: Buffer, iv: Buffer): Buffer;
export function encodeWebAuthnResponse(response: Record<string, any>): { credentialId: Buffer; json: Buffer };
export function parseRequestOptions(content: Buffer | string | null | undefined): Record<string, any>;
export function deriveHandoffKey(advSecret: Buffer | Uint8Array): Buffer;
export function handoffProof(handoffKey: Buffer, prologuePayload: Buffer): Buffer;
export function buildPrologue(o: { ref: string; deviceType?: number; keyPair?: { public: Buffer | Uint8Array; private: Buffer | Uint8Array }; nonce?: Buffer }): { keyPair: any; companionNonce: Buffer; prologuePayload: Buffer };
export function deriveContinuation(o: { ephemeralPrivate: Buffer | Uint8Array; primaryPublicKey: Buffer | Uint8Array; primaryNonce: Buffer | Uint8Array; companionNonce: Buffer | Uint8Array; deviceType?: number; ref: string }): { encryptionKey: Buffer; code: string };
export function buildEncryptedPairingRequest(o: { encryptionKey: Buffer; noisePublicKey: Buffer | Uint8Array; identityPublicKey: Buffer | Uint8Array; advSecret: Buffer | Uint8Array | string; iv?: Buffer }): Buffer;

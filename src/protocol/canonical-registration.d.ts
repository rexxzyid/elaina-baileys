/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const CANONICAL_NONCE_INFO: string;
export const CANONICAL_METADATA_TAG: string;
export const CANONICAL_ALGORITHM: string;
export interface CanonicalEncryptionMetadata {
    version: string;
    algorithm: string;
    encrypted_key: Buffer | null;
    nonce: Buffer | null;
    encrypted_data: Buffer | null;
    auth_tag: Buffer | null;
}
export interface CanonicalNoncePayload {
    nonce: string;
    fbid: string;
    timestamp: number | null;
    accessToken: string | null;
}
export interface CanonicalRegistration {
    present: boolean;
    version?: string;
    algorithm?: string;
    decrypted: boolean;
    payload: CanonicalNoncePayload | null;
    error: string | null;
}
export function parseEncryptionMetadata(pairSuccessNode: any): CanonicalEncryptionMetadata | null;
export function decryptCanonicalNonce(payload: {
    advSecretKey: string;
    noisePublicKey: Buffer | Uint8Array;
    nonce: Buffer | Uint8Array;
    encryptedData: Buffer | Uint8Array;
    authTag: Buffer | Uint8Array;
}): Buffer;
export function parseCanonicalNoncePayload(plaintext: Buffer | Uint8Array): CanonicalNoncePayload | null;
export function readCanonicalRegistration(payload: {
    pairSuccessNode: any;
    advSecretKey: string;
    noiseKey?: {
        public: Buffer | Uint8Array;
    };
}): CanonicalRegistration;

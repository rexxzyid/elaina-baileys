/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { createDecipheriv } from 'crypto';
import { hkdf } from '../crypto/index.js';
import { getBinaryNodeChild } from '../WABinary/index.js';

export const CANONICAL_NONCE_INFO = 'Canonical Ent Companion Nonce Encrypt';
export const CANONICAL_METADATA_TAG = 'encryption-metadata';
export const CANONICAL_ALGORITHM = 'aes-256-gcm';

const METADATA_FIELDS = ['encrypted_key', 'nonce', 'encrypted_data', 'auth_tag'];

const toBytes = (value) => {
    if (Buffer.isBuffer(value)) {
        return value;
    }
    if (value instanceof Uint8Array) {
        return Buffer.from(value);
    }
    if (typeof value === 'string') {
        const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
        if (/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
            return Buffer.from(normalized, 'base64');
        }
        return Buffer.from(value, 'utf8');
    }
    return null;
};

export const parseEncryptionMetadata = (pairSuccessNode) => {
    const metadataNode = getBinaryNodeChild(pairSuccessNode, CANONICAL_METADATA_TAG);
    if (!metadataNode) {
        return null;
    }
    const fields = {};
    for (const tag of METADATA_FIELDS) {
        const child = getBinaryNodeChild(metadataNode, tag);
        fields[tag] = child ? toBytes(child.content) : null;
    }
    return {
        version: metadataNode.attrs?.version || '1',
        algorithm: metadataNode.attrs?.algorithm || CANONICAL_ALGORITHM,
        ...fields
    };
};

export const decryptCanonicalNonce = ({ advSecretKey, noisePublicKey, nonce, encryptedData, authTag }) => {
    if (!advSecretKey) {
        throw new Error('missing ADV secret key');
    }
    if (!noisePublicKey?.length) {
        throw new Error('missing Noise static public key');
    }
    if (!nonce?.length || !encryptedData?.length || !authTag?.length) {
        throw new Error('incomplete encryption metadata');
    }
    const key = Buffer.from(hkdf(Buffer.from(advSecretKey, 'base64'), 32, {
        salt: Buffer.from(noisePublicKey),
        info: CANONICAL_NONCE_INFO
    }));
    const decipher = createDecipheriv(CANONICAL_ALGORITHM, key, nonce);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(encryptedData), decipher.final()]);
};

export const parseCanonicalNoncePayload = (plaintext) => {
    let parsed;
    try {
        parsed = JSON.parse(Buffer.from(plaintext).toString('utf8'));
    }
    catch {
        return null;
    }
    if (!parsed || typeof parsed !== 'object') {
        return null;
    }
    const { nonce, fbid, timestamp } = parsed;
    if (typeof nonce !== 'string' || nonce.length === 0) {
        return null;
    }
    if (fbid === undefined || fbid === null) {
        return null;
    }
    const accessToken = typeof parsed.access_token === 'string' && parsed.access_token.length > 0
        ? parsed.access_token
        : null;
    return {
        nonce,
        fbid: String(fbid),
        timestamp: typeof timestamp === 'number' ? timestamp : null,
        accessToken
    };
};

export const readCanonicalRegistration = ({ pairSuccessNode, advSecretKey, noiseKey }) => {
    const metadata = parseEncryptionMetadata(pairSuccessNode);
    if (!metadata) {
        return { present: false, decrypted: false, payload: null, error: null };
    }
    const summary = {
        present: true,
        version: metadata.version,
        algorithm: metadata.algorithm,
        decrypted: false,
        payload: null,
        error: null
    };
    if (metadata.algorithm !== CANONICAL_ALGORITHM) {
        summary.error = `unsupported encryption algorithm: ${metadata.algorithm}`;
        return summary;
    }
    try {
        const plaintext = decryptCanonicalNonce({
            advSecretKey,
            noisePublicKey: noiseKey?.public,
            nonce: metadata.nonce,
            encryptedData: metadata.encrypted_data,
            authTag: metadata.auth_tag
        });
        const payload = parseCanonicalNoncePayload(plaintext);
        if (!payload) {
            summary.error = 'invalid nonce payload';
            return summary;
        }
        summary.decrypted = true;
        summary.payload = payload;
    }
    catch (error) {
        summary.error = error.message;
    }
    return summary;
};

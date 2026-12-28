/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { createCipheriv, createHash, createHmac, hkdfSync, randomBytes } from 'crypto';
import { Curve } from '../crypto/index.js';
import { bytesToCrockford } from '../internal/generics.js';

/* Passkey companion pairing adapted from whalibmob (MIT, Kunboruto20). */
export const HANDOFF_INFO = 'shortcake-passkey-handoff-v1';
export const ENCRYPTION_INFO = 'Pairing Information Encryption Key';
export const HANDOFF_TTL_MS = 5 * 60 * 1000;

const varint = (n) => {
    const out = [];
    let v = n;
    do {
        let b = v % 128;
        v = Math.floor(v / 128);
        if (v) b |= 0x80;
        out.push(b);
    } while (v);
    return Buffer.from(out);
};
const bytesField = (num, buf) => {
    const b = Buffer.from(buf);
    return Buffer.concat([varint((num << 3) | 2), varint(b.length), b]);
};
const varintField = (num, value) => Buffer.concat([varint((num << 3) | 0), varint(value)]);

export const readFields = (buf) => {
    const input = Buffer.from(buf);
    const fields = {};
    let pos = 0;
    const readVarint = () => {
        let v = 0;
        let shift = 0;
        for (;;) {
            if (pos >= input.length) throw new Boom('truncated protobuf', { statusCode: 400 });
            const b = input[pos++];
            v += (b & 0x7f) * Math.pow(2, shift);
            if (!(b & 0x80)) return v;
            shift += 7;
        }
    };
    while (pos < input.length) {
        const tag = readVarint();
        const num = Math.floor(tag / 8);
        const wire = tag & 7;
        if (wire === 0) {
            fields[num] = readVarint();
        }
        else if (wire === 2) {
            const len = readVarint();
            if (pos + len > input.length) throw new Boom('truncated protobuf', { statusCode: 400 });
            fields[num] = input.slice(pos, pos + len);
            pos += len;
        }
        else if (wire === 5) {
            pos += 4;
        }
        else if (wire === 1) {
            pos += 8;
        }
        else {
            throw new Boom(`unsupported protobuf wire type ${wire}`, { statusCode: 400 });
        }
    }
    return fields;
};

export const encodeCompanionEphemeralIdentity = (o) => Buffer.concat([
    bytesField(1, o.publicKey),
    varintField(2, o.deviceType || 0),
    bytesField(3, Buffer.from(String(o.ref), 'utf8'))
]);

export const encodeProloguePayload = (identity, commitmentHash) => Buffer.concat([
    bytesField(1, identity),
    bytesField(2, bytesField(1, commitmentHash))
]);

export const decodePrimaryEphemeralIdentity = (buf) => {
    const f = readFields(Buffer.from(buf));
    const publicKey = f[1];
    const nonce = f[2];
    if (!Buffer.isBuffer(publicKey) || publicKey.length !== 32) {
        throw new Boom('primary ephemeral identity: unexpected public key length', { statusCode: 400 });
    }
    if (!Buffer.isBuffer(nonce) || nonce.length !== 32) {
        throw new Boom('primary ephemeral identity: unexpected nonce length', { statusCode: 400 });
    }
    return { publicKey, nonce };
};

export const encodePairingRequest = (o) => Buffer.concat([
    bytesField(1, o.companionPublicKey),
    bytesField(2, o.companionIdentityKey),
    bytesField(3, o.advSecret)
]);

export const encodeEncryptedPairingRequest = (encryptedPayload, iv) => Buffer.concat([
    bytesField(1, encryptedPayload),
    bytesField(2, iv)
]);

const toBytes = (value, what) => {
    if (value == null) throw new Boom(`passkey response: ${what} is missing`, { statusCode: 400 });
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof ArrayBuffer) return Buffer.from(value);
    if (ArrayBuffer.isView(value)) return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
    if (typeof value === 'string') {
        if (!/^[A-Za-z0-9+/_-]*={0,2}$/.test(value)) {
            throw new Boom(`passkey response: ${what} is not base64`, { statusCode: 400 });
        }
        return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    }
    throw new Boom(`passkey response: ${what} must be bytes or a base64 string`, { statusCode: 400 });
};

const b64url = (buf) => Buffer.from(buf).toString('base64url');

export const encodeWebAuthnResponse = (response) => {
    if (!response || typeof response !== 'object') {
        throw new Boom('passkey response: an assertion object is required', { statusCode: 400 });
    }
    const inner = response.response;
    if (!inner || typeof inner !== 'object') {
        throw new Boom('passkey response: response.response is missing', { statusCode: 400 });
    }
    const rawId = toBytes(response.rawId != null ? response.rawId : response.id, 'rawId');
    if (!rawId.length) throw new Boom('passkey response: rawId is empty', { statusCode: 400 });
    const body = {
        id: typeof response.id === 'string' && response.id ? response.id : b64url(rawId),
        rawId: b64url(rawId),
        type: response.type || 'public-key',
        response: {
            clientDataJSON: b64url(toBytes(inner.clientDataJSON, 'clientDataJSON')),
            authenticatorData: b64url(toBytes(inner.authenticatorData, 'authenticatorData')),
            signature: b64url(toBytes(inner.signature, 'signature')),
            userHandle: inner.userHandle == null ? null : b64url(toBytes(inner.userHandle, 'userHandle'))
        }
    };
    return { credentialId: rawId, json: Buffer.from(JSON.stringify(body), 'utf8') };
};

export const parseRequestOptions = (content) => {
    if (content == null) throw new Boom('passkey request: options are missing', { statusCode: 400 });
    const text = Buffer.isBuffer(content) ? content.toString('utf8') : String(content);
    let parsed;
    try {
        parsed = JSON.parse(text);
    }
    catch {
        throw new Boom('passkey request: options are not valid JSON', { statusCode: 400 });
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Boom('passkey request: options are not an object', { statusCode: 400 });
    }
    if (typeof parsed.challenge !== 'string' || !parsed.challenge) {
        throw new Boom('passkey request: options carry no challenge', { statusCode: 400 });
    }
    return parsed;
};

const stripPrefix = (buf) => {
    const value = Buffer.from(buf || []);
    return value.length === 33 && value[0] === 5 ? value.subarray(1) : value;
};

const hkdf = (input, salt, info, length) => Buffer.from(hkdfSync('sha256', input, salt, Buffer.from(info, 'utf8'), length));

export const deriveHandoffKey = (advSecret) =>
    hkdf(Buffer.from(advSecret), Buffer.alloc(32), HANDOFF_INFO, 32);

export const handoffProof = (handoffKey, prologuePayload) =>
    createHmac('sha256', handoffKey).update(prologuePayload).digest();

export const buildPrologue = (o) => {
    const kp = o.keyPair || Curve.generateKeyPair();
    const companionNonce = o.nonce || randomBytes(32);
    const identity = encodeCompanionEphemeralIdentity({
        publicKey: stripPrefix(kp.public),
        deviceType: o.deviceType,
        ref: o.ref
    });
    const commitment = createHash('sha256')
        .update(Buffer.concat([identity, companionNonce])).digest();
    return {
        keyPair: kp,
        companionNonce,
        prologuePayload: encodeProloguePayload(identity, commitment)
    };
};

export const deriveContinuation = (o) => {
    const primaryPub = Buffer.from(o.primaryPublicKey);
    const sharedSecret = Curve.sharedKey(stripPrefix(o.ephemeralPrivate), stripPrefix(primaryPub));
    const salt = `Companion Pairing ${o.deviceType || 0} with ref ${o.ref}`;
    const encryptionKey = hkdf(sharedSecret, Buffer.from(salt, 'utf8'), ENCRYPTION_INFO, 32);
    const digest = createHash('sha256')
        .update(Buffer.concat([Buffer.from(o.companionNonce), primaryPub])).digest();
    const codeBytes = Buffer.alloc(5);
    for (let i = 0; i < 5; i++) codeBytes[i] = o.primaryNonce[i] ^ digest[i];
    const encoded = bytesToCrockford(codeBytes);
    return { encryptionKey, code: `${encoded.slice(0, 4)}-${encoded.slice(4)}` };
};

export const buildEncryptedPairingRequest = (o) => {
    const iv = o.iv || randomBytes(12);
    const plain = encodePairingRequest({
        companionPublicKey: stripPrefix(o.noisePublicKey),
        companionIdentityKey: stripPrefix(o.identityPublicKey),
        advSecret: Buffer.from(o.advSecret)
    });
    const cipher = createCipheriv('aes-256-gcm', o.encryptionKey, iv);
    const sealed = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    return encodeEncryptedPairingRequest(sealed, iv);
};

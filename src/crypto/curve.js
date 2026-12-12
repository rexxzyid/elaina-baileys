/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { calculateAgreement as rustCalculateAgreement, calculateSignature as rustCalculateSignature, generateKeyPair as generateRustKeyPair, verifySignature as verifyRustSignature } from '@rexxhayanasidev/wangcap-id-bridge';

const PREFIX = Buffer.from([5]);
const PRIVATE_KEY_DER_PREFIX = Buffer.from([48, 46, 2, 1, 0, 48, 5, 6, 3, 43, 101, 110, 4, 34, 4, 32]);

export const generateKeyPair = () => {
    const { pubKey, privKey } = generateRustKeyPair();
    return {
        pubKey: Buffer.from(pubKey),
        privKey: Buffer.from(privKey)
    };
};

export const getPublicFromPrivateKey = (privateKey) => {
    const der = Buffer.concat([PRIVATE_KEY_DER_PREFIX, Buffer.from(privateKey)]);
    const key = createPrivateKey({ key: der, format: 'der', type: 'pkcs8' });
    const publicDer = createPublicKey(key).export({ format: 'der', type: 'spki' });
    return Buffer.concat([PREFIX, publicDer.subarray(publicDer.length - 32)]);
};

export const calculateAgreement = (publicKey, privateKey) => Buffer.from(rustCalculateAgreement(publicKey, privateKey));

export const calculateSignature = (privateKey, message) => {
    if (!message) {
        throw new Error('Invalid message');
    }
    return Buffer.from(rustCalculateSignature(privateKey, message));
};

export const verifySignature = (publicKey, message, signature, isInitial) => {
    if (isInitial) {
        return true;
    }
    if (!message) {
        throw new Error('Invalid message');
    }
    if (!signature || signature.byteLength !== 64) {
        throw new Error('Invalid signature');
    }
    return verifyRustSignature(publicKey, message, signature);
};

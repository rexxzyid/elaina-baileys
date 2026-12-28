import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Curve } from '../src/crypto/index.js';
import * as Passkey from '../src/auth/passkey-pairing.js';
import { createNativeStore } from '../src/native/registration.js';
import {
    adoptCanonicalNumber,
    checkSessionAlive,
    createFileDeviceCache,
    refreshSessionVersion
} from '../src/native/session.js';

test('passkey WebAuthn response normalizes base64url and binary members', () => {
    const rawId = Buffer.alloc(16, 5);
    const clientData = Buffer.from('{"type":"webauthn.get"}');
    const authData = Buffer.alloc(37, 1);
    const signature = Buffer.alloc(64, 2);
    const encoded = Passkey.encodeWebAuthnResponse({
        id: rawId.toString('base64url'),
        rawId: rawId.toString('base64url'),
        type: 'public-key',
        response: {
            clientDataJSON: clientData.toString('base64url'),
            authenticatorData: authData.toString('base64url'),
            signature: signature.toString('base64url'),
            userHandle: null
        }
    });
    assert.deepEqual(encoded.credentialId, rawId);
    const parsed = JSON.parse(encoded.json.toString('utf8'));
    assert.equal(parsed.rawId, rawId.toString('base64url'));
    assert.equal(parsed.response.clientDataJSON, clientData.toString('base64url'));
    assert.equal(parsed.response.userHandle, null);
    assert.deepEqual(Passkey.parseRequestOptions('{"challenge":"abc"}').challenge, 'abc');
    assert.throws(() => Passkey.parseRequestOptions('{}'), /no challenge/);
    assert.throws(() => Passkey.parseRequestOptions('not-json'), /not valid JSON/);
    assert.throws(() => Passkey.encodeWebAuthnResponse(null), /assertion object/);
});

test('passkey prologue and continuation derive matching code and encryption key', () => {
    const ref = 'REF-PASSKEY-1';
    const deviceType = 1;
    const prologue = Passkey.buildPrologue({ ref, deviceType });
    assert.equal(prologue.companionNonce.length, 32);
    const primary = Curve.generateKeyPair();
    const primaryNonce = randomBytes(32);
    const derived = Passkey.deriveContinuation({
        ephemeralPrivate: prologue.keyPair.private,
        primaryPublicKey: primary.public,
        primaryNonce,
        companionNonce: prologue.companionNonce,
        deviceType,
        ref
    });
    assert.match(derived.code, /^[1-9A-Z]{4}-[1-9A-Z]{4}$/);
    const shared = Curve.sharedKey(prologue.keyPair.private, primary.public);
    const salt = `Companion Pairing ${deviceType} with ref ${ref}`;
    const expectedKey = Buffer.from(hkdfSync('sha256', shared, Buffer.from(salt, 'utf8'),
        Buffer.from(Passkey.ENCRYPTION_INFO, 'utf8'), 32));
    assert.deepEqual(derived.encryptionKey, expectedKey);
    const noisePub = Buffer.alloc(32, 9);
    const identityPub = Buffer.alloc(32, 8);
    const adv = Buffer.alloc(32, 7);
    const request = Passkey.buildEncryptedPairingRequest({
        encryptionKey: derived.encryptionKey,
        noisePublicKey: noisePub,
        identityPublicKey: identityPub,
        advSecret: adv
    });
    const fields = Passkey.readFields(request);
    assert.equal(fields[2].length, 12);
    const sealed = fields[1];
    const decipher = createDecipheriv('aes-256-gcm', derived.encryptionKey, fields[2]);
    decipher.setAuthTag(sealed.subarray(sealed.length - 16));
    const plain = Buffer.concat([decipher.update(sealed.subarray(0, sealed.length - 16)), decipher.final()]);
    const inner = Passkey.readFields(plain);
    assert.deepEqual(inner[1], noisePub);
    assert.deepEqual(inner[2], identityPub);
    assert.deepEqual(inner[3], adv);
    const primaryPub = Buffer.alloc(32, 3);
    const encodedPrimary = Buffer.concat([
        Buffer.from([0x0a, 0x20]), primaryPub,
        Buffer.from([0x12, 0x20]), primaryNonce
    ]);
    const decoded = Passkey.decodePrimaryEphemeralIdentity(encodedPrimary);
    assert.deepEqual(decoded.publicKey, primaryPub);
    assert.deepEqual(decoded.nonce, primaryNonce);
    const prologueFields = Passkey.readFields(prologue.prologuePayload);
    assert.ok(prologueFields[1].length > 0);
    assert.equal(prologueFields[2].length, 34);
});

test('passkey handoff proof is deterministic and malformed inputs throw', () => {
    const key = Passkey.deriveHandoffKey(Buffer.alloc(32, 1));
    const proof = Passkey.handoffProof(key, Buffer.from('payload'));
    assert.equal(proof.length, 32);
    assert.deepEqual(proof, createHmac('sha256', key).update('payload').digest());
    assert.throws(() => Passkey.decodePrimaryEphemeralIdentity(Buffer.alloc(4)), /truncated|unexpected/);
    assert.throws(() => Passkey.encodeWebAuthnResponse({ response: { clientDataJSON: 'x', authenticatorData: 'y', signature: 'z' } }), /rawId is missing/);
});

test('session health utilities probe, adopt canonical number and refresh versions', async () => {
    const store = createNativeStore('5596976042705', {
        device: 'iphone18promax',
        env: {}
    });
    const alive = await checkSessionAlive(store, {
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport: async () => ({ status: 'ok', login: '559676042705' })
    });
    assert.equal(alive.alive, true);
    assert.equal(alive.canonical, '559676042705');
    assert.equal(alive.mismatch, true);
    assert.equal(store.phoneNumber, '5596976042705');
    const adopted = await adoptCanonicalNumber(store, alive.canonical);
    assert.equal(adopted.renamed, true);
    assert.equal(store.phoneNumber, '559676042705');
    assert.equal(store.phoneKey, '559676042705');
    const noChange = await adoptCanonicalNumber(store, '559676042705');
    assert.equal(noChange.renamed, false);
    const refreshed = await refreshSessionVersion(store, { version: '2.26.50.1' });
    assert.equal(refreshed.changed, true);
    assert.equal(store.version, '2.26.50.1');
    const explicit = await refreshSessionVersion(store, { version: '2.26.49.75' });
    assert.equal(explicit.changed, true);
    assert.equal(explicit.keptNewer, false);
    assert.equal(store.version, '2.26.49.75');
    const dead = await checkSessionAlive(store, {
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport: async () => {
            throw new Error('network');
        }
    });
    assert.equal(dead.alive, false);
    assert.match(dead.error, /network/);
});

test('file device cache persists values with TTL semantics', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'elaina-cache-'));
    const file = path.join(dir, 'devices.json');
    try {
        const cache = createFileDeviceCache(file, { ttlMs: 50 });
        await cache.set('user@s.whatsapp.net', [{ device: 1 }]);
        assert.deepEqual(await cache.get('user@s.whatsapp.net'), [{ device: 1 }]);
        const reloaded = createFileDeviceCache(file, { ttlMs: 50 });
        assert.deepEqual(await reloaded.get('user@s.whatsapp.net'), [{ device: 1 }]);
        await new Promise(resolve => setTimeout(resolve, 70));
        assert.equal(await reloaded.get('user@s.whatsapp.net'), undefined);
        await reloaded.set('a', 1, 0);
        await reloaded.set('b', 2, 0);
        await reloaded.del('a');
        assert.equal(await reloaded.get('a'), undefined);
        assert.equal(await reloaded.get('b'), 2);
        await reloaded.flushAll();
        assert.equal(await reloaded.get('b'), undefined);
        await reloaded.close();
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});

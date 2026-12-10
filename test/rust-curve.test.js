/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import * as originalCurve from 'libsignal/src/curve.js';
import '../src/Signal/libsignal.js';
import * as rustCurve from '../src/crypto/curve.js';
import { GroupCipher, GroupSessionBuilder, SenderKeyDistributionMessage, SenderKeyName } from '../src/Signal/Group/index.js';

test('curve Rust kompatibel dengan curve libsignal', () => {
    const a = rustCurve.generateKeyPair();
    const b = rustCurve.generateKeyPair();
    const message = Buffer.alloc(48, 9);
    const signature = rustCurve.calculateSignature(a.privKey, message);
    assert.equal(rustCurve.verifySignature(a.pubKey, message, signature), true);
    assert.equal(originalCurve.verifySignature(a.pubKey, message, signature), true);
    assert.equal(rustCurve.verifySignature(a.pubKey, message, originalCurve.calculateSignature(a.privKey, message)), true);
    assert.equal(rustCurve.verifySignature(a.pubKey, message, Buffer.alloc(64, 0), true), true);
    assert.equal(
        rustCurve.calculateAgreement(b.pubKey, a.privKey).equals(originalCurve.calculateAgreement(b.pubKey, a.privKey)),
        true
    );
    assert.equal(rustCurve.getPublicFromPrivateKey(a.privKey).equals(a.pubKey), true);
});

test('curve Rust terpasang pada libsignal internal', () => {
    const require = createRequire(import.meta.url);
    const curve = require('libsignal/src/curve.js');
    assert.equal(curve.calculateAgreement, rustCurve.calculateAgreement);
    assert.equal(curve.calculateSignature, rustCurve.calculateSignature);
    assert.equal(curve.verifySignature, rustCurve.verifySignature);
});

test('GroupCipher bolak-balik dengan curve Rust', async () => {
    const require = createRequire(import.meta.url);
    const { ProtocolAddress } = require('libsignal');
    const { SenderKeyRecord } = await import('../src/Signal/Group/index.js');
    const makeStore = () => ({
        records: new Map(),
        async loadSenderKey(name) {
            return this.records.get(name.toString()) || new SenderKeyRecord();
        },
        async storeSenderKey(name, record) {
            this.records.set(name.toString(), record);
        }
    });
    const senderStore = makeStore();
    const receiverStore = makeStore();
    const senderName = new SenderKeyName('120363000000000000@g.us', new ProtocolAddress('62811', 1));
    const receiverName = new SenderKeyName('120363000000000000@g.us', new ProtocolAddress('62812', 1));
    const skdm = await new GroupSessionBuilder(senderStore).create(senderName);
    await new GroupSessionBuilder(receiverStore).process(receiverName, new SenderKeyDistributionMessage(null, null, null, null, skdm.serialize()));
    const plaintext = Buffer.from('pesan grup');
    const ciphertext = await new GroupCipher(senderStore, senderName).encrypt(plaintext);
    const decrypted = await new GroupCipher(receiverStore, receiverName).decrypt(ciphertext);
    assert.equal(Buffer.from(decrypted).equals(plaintext), true);
});

const makeSessionStore = (identity, registrationId, preKeys = {}, signedPreKey = null) => {
    const sessions = new Map();
    return {
        async loadSession(address) {
            return sessions.get(address);
        },
        async storeSession(address, record) {
            sessions.set(address, record);
        },
        getOurIdentity: () => identity,
        getOurRegistrationId: () => registrationId,
        isTrustedIdentity: () => true,
        async loadPreKey(id) {
            const key = preKeys[id];
            return key ? { privKey: key.keyPair.privKey, pubKey: key.keyPair.pubKey } : undefined;
        },
        async removePreKey(id) {
            delete preKeys[id];
        },
        async loadSignedPreKey(id) {
            return signedPreKey && signedPreKey.keyId === id
                ? { privKey: signedPreKey.keyPair.privKey, pubKey: signedPreKey.keyPair.pubKey }
                : undefined;
        },
        async loadSenderKey() {
            return undefined;
        },
        async storeSenderKey() { }
    };
};

test('sesi 1:1 libsignal berjalan dengan curve Rust', async () => {
    const require = createRequire(import.meta.url);
    const libsignal = require('libsignal');
    const identityA = libsignal.keyhelper.generateIdentityKeyPair();
    const identityB = libsignal.keyhelper.generateIdentityKeyPair();
    const preKeyB = libsignal.keyhelper.generatePreKey(7);
    const signedPreKeyB = libsignal.keyhelper.generateSignedPreKey(identityB, 9);
    const storeA = makeSessionStore(identityA, 1111);
    const storeB = makeSessionStore(identityB, 2222, { 7: preKeyB }, signedPreKeyB);
    const addressA = new libsignal.ProtocolAddress('62811', 1);
    const addressB = new libsignal.ProtocolAddress('62812', 1);
    await new libsignal.SessionBuilder(storeA, addressB).initOutgoing({
        registrationId: 2222,
        identityKey: identityB.pubKey,
        preKey: { keyId: preKeyB.keyId, publicKey: preKeyB.keyPair.pubKey },
        signedPreKey: {
            keyId: signedPreKeyB.keyId,
            publicKey: signedPreKeyB.keyPair.pubKey,
            signature: signedPreKeyB.signature
        }
    });
    const first = await new libsignal.SessionCipher(storeA, addressB).encrypt(Buffer.from('halo'));
    const plaintext = await new libsignal.SessionCipher(storeB, addressA).decryptPreKeyWhisperMessage(first.body);
    assert.equal(Buffer.from(plaintext).toString(), 'halo');
    const reply = await new libsignal.SessionCipher(storeB, addressA).encrypt(Buffer.from('balas'));
    const replyPlaintext = await new libsignal.SessionCipher(storeA, addressB).decryptWhisperMessage(reply.body);
    assert.equal(Buffer.from(replyPlaintext).toString(), 'balas');
});

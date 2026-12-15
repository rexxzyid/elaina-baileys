import assert from 'node:assert/strict';
import test from 'node:test';
import { makeLibSignalRepository } from '../src/Signal/libsignal.js';
import { initAuthCreds } from '../src/auth/utils.js';
import { Curve } from '../src/crypto/index.js';
import { generateSignalPubKey } from '../src/public-api.js';

const logger = { child: () => logger, trace() {}, debug() {}, info() {}, warn() {}, error() {} };
const aliceJid = '6281111111111@s.whatsapp.net';
const bobJid = '6282222222222@s.whatsapp.net';
const makeAuth = () => {
    const store = new Map();
    return {
        store,
        creds: initAuthCreds(),
        keys: {
            get: async (type, ids) => {
                const result = {};
                for (const id of ids) {
                    const value = store.get(type + ':' + id);
                    if (value !== undefined) {
                        result[id] = value;
                    }
                }
                return result;
            },
            set: async (data) => {
                for (const [type, entries] of Object.entries(data)) {
                    for (const [id, value] of Object.entries(entries)) {
                        if (value === null) {
                            store.delete(type + ':' + id);
                        }
                        else {
                            store.set(type + ':' + id, value);
                        }
                    }
                }
            },
            transaction: async (work) => work()
        }
    };
};
test('snapshot legacy interop dua arah dan fallback JS', async () => {
    const aliceAuth = makeAuth();
    const bobAuth = makeAuth();
    const bobPreKey = Curve.generateKeyPair();
    await bobAuth.keys.set({ 'pre-key': { 5: { public: bobPreKey.public, private: bobPreKey.private } } });
    const alice = makeLibSignalRepository(aliceAuth, logger, async () => null);
    const bob = makeLibSignalRepository(bobAuth, logger, async () => null);
    await alice.injectE2ESession({
        jid: bobJid,
        session: {
            registrationId: bobAuth.creds.registrationId,
            identityKey: generateSignalPubKey(bobAuth.creds.signedIdentityKey.public),
            signedPreKey: {
                keyId: bobAuth.creds.signedPreKey.keyId,
                publicKey: generateSignalPubKey(bobAuth.creds.signedPreKey.keyPair.public),
                signature: bobAuth.creds.signedPreKey.signature
            },
            preKey: {
                keyId: 5,
                publicKey: generateSignalPubKey(bobPreKey.public)
            }
        }
    });
    const first = await alice.encryptMessage({ jid: bobJid, data: Buffer.from('halo bob') });
    assert.equal(first.type, 'pkmsg');
    const firstPlain = await bob.decryptMessage({ jid: aliceJid, type: first.type, ciphertext: first.ciphertext });
    assert.equal(Buffer.from(firstPlain).toString(), 'halo bob');
    assert.equal(bobAuth.store.has('pre-key:5'), false);
    const reply = await bob.encryptMessage({ jid: aliceJid, data: Buffer.from('halo alice') });
    const replyPlain = await alice.decryptMessage({ jid: bobJid, type: reply.type, ciphertext: reply.ciphertext });
    assert.equal(Buffer.from(replyPlain).toString(), 'halo alice');
    const second = await alice.encryptMessage({ jid: bobJid, data: Buffer.from('lagi') });
    await bobAuth.keys.set({ 'identity-key': { '6281111111111.0': Buffer.alloc(3) } });
    const secondPlain = await bob.decryptMessage({ jid: aliceJid, type: second.type, ciphertext: second.ciphertext });
    assert.equal(Buffer.from(secondPlain).toString(), 'lagi');
    alice.close();
    bob.close();
});

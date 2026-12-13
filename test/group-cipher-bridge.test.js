import assert from 'node:assert/strict';
import test from 'node:test';
import { makeLibSignalRepository } from '../src/Signal/libsignal.js';
import { GroupCipher } from '../src/Signal/Group/group_cipher.js';
import { GroupSessionBuilder } from '../src/Signal/Group/group-session-builder.js';
import { SenderKeyName } from '../src/Signal/Group/sender-key-name.js';
import { SenderKeyRecord } from '../src/Signal/Group/sender-key-record.js';
import { SenderKeyDistributionMessage } from '../src/Signal/Group/sender-key-distribution-message.js';

const logger = { child: () => logger, trace() {}, debug() {}, info() {}, warn() {}, error() {} };
const group = '120363434245991404@g.us';
const aliceJid = '6281111111111:1@s.whatsapp.net';
const bobJid = '6282222222222:1@s.whatsapp.net';

const makeAuth = () => {
    const store = new Map();
    return {
        store,
        creds: {
            registrationId: 1234,
            signedIdentityKey: { private: Buffer.alloc(32, 7), public: Buffer.alloc(32, 8) },
            signedPreKey: { keyPair: { private: Buffer.alloc(32, 9), public: Buffer.alloc(32, 10) } }
        },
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
            transaction: async (fn) => fn()
        }
    };
};

const jsStorage = (auth) => ({
    loadSenderKey: async (name) => {
        const { [name.toString()]: key } = await auth.keys.get('sender-key', [name.toString()]);
        return key ? SenderKeyRecord.deserialize(key) : new SenderKeyRecord();
    },
    storeSenderKey: async (name, record) => {
        await auth.keys.set({ 'sender-key': { [name.toString()]: Buffer.from(JSON.stringify(record.serialize()), 'utf-8') } });
    }
});

const senderName = () => new SenderKeyName(group, { id: '6281111111111', deviceId: 1, toString: () => '6281111111111.1' });

test('legacy js sender key record works through bridge and back to js', async () => {
    const aliceAuth = makeAuth();
    const bobAuth = makeAuth();
    const aliceJs = jsStorage(aliceAuth);
    const bobJs = jsStorage(bobAuth);
    const name = senderName();
    await aliceJs.storeSenderKey(name, new SenderKeyRecord());
    const skdm = await new GroupSessionBuilder(aliceJs).create(name);
    await bobJs.storeSenderKey(name, new SenderKeyRecord());
    await new GroupSessionBuilder(bobJs).process(name, skdm);
    const aliceRepo = makeLibSignalRepository(aliceAuth, logger, async () => null);
    const bobRepo = makeLibSignalRepository(bobAuth, logger, async () => null);
    const { ciphertext, senderKeyDistributionMessage } = await aliceRepo.encryptGroupMessage({ group, meId: aliceJid, data: Buffer.from('halo dari record js lama') });
    assert.ok(senderKeyDistributionMessage.length > 0);
    const plain = await bobRepo.decryptGroupMessage({ group, authorJid: aliceJid, msg: ciphertext });
    assert.equal(Buffer.from(plain).toString(), 'halo dari record js lama');
    const stored = aliceAuth.store.get('sender-key:' + name.toString());
    assert.doesNotThrow(() => JSON.parse(Buffer.from(stored).toString('utf-8')));
    const second = await aliceRepo.encryptGroupMessage({ group, meId: aliceJid, data: Buffer.from('pesan kedua') });
    const jsPlain = await new GroupCipher(bobJs, name).decrypt(second.ciphertext);
    assert.equal(Buffer.from(jsPlain).toString(), 'pesan kedua');
});

test('bridge created sender key record works through js cipher', async () => {
    const aliceAuth = makeAuth();
    const bobAuth = makeAuth();
    const aliceRepo = makeLibSignalRepository(aliceAuth, logger, async () => null);
    const bobRepo = makeLibSignalRepository(bobAuth, logger, async () => null);
    const skdm = await aliceRepo.getSenderKeyDistributionMessage({ group, meId: aliceJid });
    await bobRepo.processSenderKeyDistributionMessage({ item: { groupId: group, axolotlSenderKeyDistributionMessage: skdm }, authorJid: aliceJid });
    const { ciphertext } = await aliceRepo.encryptGroupMessage({ group, meId: aliceJid, data: Buffer.from('halo bridge') });
    const plain = await bobRepo.decryptGroupMessage({ group, authorJid: aliceJid, msg: ciphertext });
    assert.equal(Buffer.from(plain).toString(), 'halo bridge');
    const name = senderName();
    const bobJs = jsStorage(bobAuth);
    const second = await aliceRepo.encryptGroupMessage({ group, meId: aliceJid, data: Buffer.from('bridge ke js') });
    const jsPlain = await new GroupCipher(bobJs, name).decrypt(second.ciphertext);
    assert.equal(Buffer.from(jsPlain).toString(), 'bridge ke js');
    const jsSkdm = new SenderKeyDistributionMessage(null, null, null, null, skdm);
    assert.ok(jsSkdm.getId() > 0);
});

test('corrupt sender key record falls back without throwing storage format error', async () => {
    const aliceAuth = makeAuth();
    const name = senderName();
    aliceAuth.store.set('sender-key:' + name.toString(), Buffer.from('bukan json bukan protobuf'));
    const aliceRepo = makeLibSignalRepository(aliceAuth, logger, async () => null);
    await assert.rejects(() => aliceRepo.encryptGroupMessage({ group, meId: aliceJid, data: Buffer.from('x') }));
});

import assert from 'node:assert/strict';
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { proto } from '../WAProto/index.js';
import { Curve, derivePairingCodeKey } from '../src/crypto/index.js';
import { bytesToCrockford } from '../src/internal/generics.js';
import { PrimaryMessageStore } from '../src/primary/message-store.js';
import {
    buildHistoryExport,
    buildHistorySyncNotification,
    encodeHistorySyncBlob
} from '../src/primary/history-export.js';
import { PrimaryLinking, parseCompanionQr } from '../src/primary/linking.js';

const wrapWithCode = async (code, key32) => {
    const salt = randomBytes(32);
    const iv = randomBytes(16);
    const key = await derivePairingCodeKey(code, salt);
    const cipher = createCipheriv('aes-256-ctr', key, iv);
    return Buffer.concat([salt, iv, Buffer.concat([cipher.update(key32), cipher.final()])]);
};

const unwrapWithCode = async (code, wrapped) => {
    const salt = wrapped.subarray(0, 32);
    const iv = wrapped.subarray(32, 48);
    const key = await derivePairingCodeKey(code, salt);
    const decipher = createCipheriv('aes-256-ctr', key, iv);
    return Buffer.concat([decipher.update(wrapped.subarray(48, 80)), decipher.final()]);
};

test('primary message store trims per chat and exports valid HistorySync blobs', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'elaina-primary-'));
    const file = path.join(dir, 'messages.json');
    try {
        const store = new PrimaryMessageStore(file, { maxPerChat: 2, maxTotal: 10 });
        store.append({ chatId: 'a@s.whatsapp.net', id: '1', fromMe: false, messageTimestamp: 100, message: { conversation: 'one' } });
        store.append({ chatId: 'a@s.whatsapp.net', id: '2', fromMe: true, messageTimestamp: 101, message: { conversation: 'two' } });
        store.append({ chatId: 'a@s.whatsapp.net', id: '3', fromMe: false, messageTimestamp: 102, message: { conversation: 'three' } });
        assert.equal(store.getMessages('a@s.whatsapp.net').length, 2);
        assert.equal(store.getMessages('a@s.whatsapp.net')[0].id, '2');
        store.append({ chatId: 'b@s.whatsapp.net', id: '4', fromMe: false, messageTimestamp: 103, message: { conversation: 'four' } });
        assert.equal(store.listChats().length, 2);
        assert.equal(store.revoke('a@s.whatsapp.net', '3'), true);
        assert.equal(store.getMessages('a@s.whatsapp.net').length, 1);
        const exportData = buildHistoryExport(store);
        assert.equal(exportData.inline, true);
        assert.equal(exportData.counts.chats, 2);
        assert.equal(exportData.counts.messages, 2);
        const raw = inflateSync(exportData.blob);
        const sync = proto.HistorySync.decode(raw);
        assert.equal(sync.conversations.length, 2);
        assert.equal(sync.progress, 100);
        const notification = buildHistorySyncNotification(exportData.blob);
        assert.deepEqual(Buffer.from(notification.message.protocolMessage.historySyncNotification.initialHistBootstrapInlinePayload), exportData.blob);
        assert.equal(notification.message.protocolMessage.type, 5);
        const blob2 = encodeHistorySyncBlob(store.snapshot(), { syncType: 0, chunkOrder: 1, progress: 50 });
        const sync2 = proto.HistorySync.decode(inflateSync(blob2));
        assert.equal(sync2.chunkOrder, 1);
        assert.equal(sync2.progress, 50);
        const reloaded = new PrimaryMessageStore(file, { maxPerChat: 2, maxTotal: 10 });
        assert.equal(reloaded.listChats().length, 2);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('primary linking approves a pairing code through the companion_finish exchange', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'elaina-link-'));
    const journalPath = path.join(dir, 'primary-linking.json');
    try {
        const code = bytesToCrockford(randomBytes(5));
        const identity = Curve.generateKeyPair();
        const companionIdentity = Curve.generateKeyPair();
        const companionEphemeral = Curve.generateKeyPair();
        const noise = randomBytes(32);
        const ref = Buffer.from('ref-code-1');
        const wrapped = await wrapWithCode(code, companionEphemeral.public);
        const notification = {
            tag: 'notification',
            attrs: { type: 'link_code_companion_reg' },
            content: [{
                tag: 'link_code_companion_reg',
                attrs: { stage: 'companion_hello' },
                content: [
                    { tag: 'link_code_pairing_ref', attrs: {}, content: ref },
                    { tag: 'companion_server_auth_key_pub', attrs: {}, content: noise },
                    { tag: 'link_code_pairing_wrapped_companion_ephemeral_pub', attrs: {}, content: wrapped }
                ]
            }]
        };
        let phase = 'hello';
        let expectedSecret = null;
        let linking;
        const iqCalls = [];
        const sendIq = async (node) => {
            iqCalls.push(node);
            if (phase === 'hello') {
                const reg = node.content.find(c => c.tag === 'link_code_companion_reg');
                assert.equal(reg.attrs.stage, 'primary_hello');
                const wrappedPrimary = reg.content.find(c => c.tag === 'link_code_pairing_wrapped_primary_ephemeral_pub').content;
                const primaryEphemeralPub = await unwrapWithCode(code, wrappedPrimary);
                const shared = Curve.sharedKey(companionEphemeral.private, primaryEphemeralPub);
                const random = randomBytes(32);
                const plain = Buffer.concat([
                    Buffer.from(companionIdentity.public),
                    Buffer.from(identity.public),
                    random
                ]);
                const salt = randomBytes(32);
                const iv = randomBytes(12);
                const key = Buffer.from(hkdfSync('sha256', shared, salt, Buffer.from('link_code_pairing_key_bundle_encryption_key', 'utf8'), 32));
                const cipher = createCipheriv('aes-256-gcm', key, iv);
                const sealed = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
                const bundle = Buffer.concat([salt, iv, sealed]);
                const identityShared = Curve.sharedKey(identity.private, companionIdentity.public);
                expectedSecret = Buffer.from(hkdfSync('sha256', Buffer.concat([shared, identityShared, random]), Buffer.alloc(32), Buffer.from('adv_secret', 'utf8'), 32)).toString('base64');
                const finishNotification = {
                    tag: 'notification',
                    attrs: { type: 'link_code_companion_reg' },
                    content: [{
                        tag: 'link_code_companion_reg',
                        attrs: { stage: 'companion_finish' },
                        content: [
                            { tag: 'link_code_pairing_ref', attrs: {}, content: ref },
                            { tag: 'companion_identity_public', attrs: {}, content: Buffer.from(companionIdentity.public) },
                            { tag: 'link_code_pairing_wrapped_key_bundle', attrs: {}, content: bundle }
                        ]
                    }]
                };
                setImmediate(() => linking.handleNotification(finishNotification));
                phase = 'finish';
                return { tag: 'iq', attrs: { type: 'result' } };
            }
            phase = 'pair';
            return {
                tag: 'iq',
                attrs: { type: 'result' },
                content: [{ tag: 'device', attrs: { jid: '6281234567890:2@s.whatsapp.net' } }]
            };
        };
        linking = new PrimaryLinking({
            sendIq,
            identity,
            ownPhone: '6281234567890@s.whatsapp.net',
            journalPath,
            timeoutMs: 2000
        });
        assert.equal(linking.handleNotification(notification), true);
        assert.equal(linking.pendingInvitations().length, 1);
        assert.equal(linking.handleNotification({ tag: 'notification', attrs: { type: 'link_code_companion_reg' }, content: [{ tag: 'link_code_companion_reg', attrs: { stage: 'companion_hello' }, content: [] }] }), false);
        const result = await linking.approve(code);
        assert.equal(result.status, 'linked');
        assert.equal(result.method, 'code');
        assert.equal(result.deviceId, 2);
        assert.equal(result.keyIndex, 1);
        assert.equal(result.advSecret, expectedSecret);
        assert.equal(linking.pendingInvitations().length, 0);
        assert.equal(iqCalls.length, 2);
        const pairIq = iqCalls[1];
        assert.equal(pairIq.content[0].tag, 'pair-device');
        const pairTags = pairIq.content[0].content.map(c => c.tag);
        assert.ok(pairTags.includes('device-identity'));
        assert.ok(pairTags.includes('key-index-list'));
        assert.ok(pairTags.includes('pem'));
        const journal = JSON.parse(await readFile(journalPath, 'utf8'));
        assert.equal(journal.adv.currentIndex, 1);
        assert.equal(journal.linked.length, 1);

        phase = 'pair';
        const qrRef = Buffer.from('ref-qr-1');
        const qrNoise = randomBytes(32);
        const qrPeer = Buffer.from(Curve.generateKeyPair().public);
        const qrSecret = randomBytes(32);
        const qr = [qrRef.toString('utf8'), qrNoise.toString('base64'), qrPeer.toString('base64'), qrSecret.toString('base64'), '1'].join(',');
        const parsedQr = parseCompanionQr(qr);
        assert.deepEqual(parsedQr.noise, qrNoise);
        assert.equal(parsedQr.platformId, 1);
        const qrResult = await linking.approveQr(qr);
        assert.equal(qrResult.status, 'linked');
        assert.equal(qrResult.method, 'qr');
        assert.equal(qrResult.keyIndex, 2);
        assert.equal(qrResult.advSecret, qrSecret.toString('base64'));
        assert.equal(qrResult.deviceId, 2);
        assert.equal(linking.listLinkedDevices().length, 2);
        const journal2 = JSON.parse(await readFile(journalPath, 'utf8'));
        assert.equal(journal2.adv.currentIndex, 2);
        assert.deepEqual(journal2.adv.validIndexes, [0, 1, 2]);
        linking.close();
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});

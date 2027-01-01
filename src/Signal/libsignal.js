/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */

import { createRequire } from 'node:module';
import { PreKeyWhisperMessage } from 'libsignal/src/protobufs.js';
import { LRUCache } from 'lru-cache';
import { generateSignalPubKey } from '../public-api.js';
import { isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidDecode, transferDevice, WAJIDDomains } from '../WABinary/index.js';
import { SenderKeyName } from './Group/sender-key-name.js';
import { SenderKeyRecord } from './Group/sender-key-record.js';
import { GroupCipher, GroupSessionBuilder, SenderKeyDistributionMessage } from './Group/index.js';
import { LIDMappingStore } from './lid-mapping.js';
import { UsernameMappingStore } from './username-mapping.js';
import * as rustCurve from '../crypto/curve.js';
import { decryptPreKeyWithSnapshot, decryptWhisperWithSnapshot, encryptWithSnapshot, GroupCipher as RustGroupCipher, GroupSessionBuilder as RustGroupSessionBuilder, processBundleWithSnapshot, ProtocolAddress as RustProtocolAddress, SenderKeyDistributionMessage as RustSenderKeyDistributionMessage, SenderKeyName as RustSenderKeyName } from '@rexxhayanasidev/wangcap-id-bridge';

const require = createRequire(import.meta.url);
const curvePath = require.resolve('libsignal/src/curve.js');
const cachedCurve = require.cache[curvePath];
if (cachedCurve) {
    Object.assign(cachedCurve.exports, rustCurve);
}
else {
    require.cache[curvePath] = {
        id: curvePath,
        filename: curvePath,
        loaded: true,
        exports: rustCurve
    };
}
const libsignal = require('libsignal');

function extractIdentityFromPkmsg(ciphertext) {
    try {
        if (!ciphertext || ciphertext.length < 2) {
            return undefined;
        }

        const version = ciphertext[0];
        if ((version & 0xf) !== 3) {
            return undefined;
        }

        const preKeyProto = PreKeyWhisperMessage.decode(ciphertext.slice(1));
        if (preKeyProto.identityKey?.length === 33) {
            return new Uint8Array(preKeyProto.identityKey);
        }
        return undefined;
    }
    catch {
        return undefined;
    }
}

const readProtoVarint = (buffer, offset) => {
    let value = 0n;
    let shift = 0n;
    let position = offset;
    while (position < buffer.length) {
        const byte = buffer[position++];
        value |= BigInt(byte & 0x7f) << shift;
        if ((byte & 0x80) === 0) {
            return { value: Number(value), next: position };
        }
        shift += 7n;
        if (shift > 63n) {
            throw new Error('invalid sender key record varint');
        }
    }
    throw new Error('truncated sender key record varint');
};
const readProtoFields = (buffer) => {
    const fields = [];
    let offset = 0;
    while (offset < buffer.length) {
        const tag = readProtoVarint(buffer, offset);
        offset = tag.next;
        const field = Math.floor(tag.value / 8);
        const wire = tag.value % 8;
        if (wire === 0) {
            const value = readProtoVarint(buffer, offset);
            offset = value.next;
            fields.push({ field, value: value.value });
        }
        else if (wire === 2) {
            const length = readProtoVarint(buffer, offset);
            offset = length.next;
            const end = offset + length.value;
            if (end > buffer.length) {
                throw new Error('truncated sender key record field');
            }
            fields.push({ field, value: buffer.subarray(offset, end) });
            offset = end;
        }
        else {
            throw new Error('unsupported sender key record wire type ' + wire);
        }
    }
    return fields;
};
const bufferJson = (bytes) => ({ type: 'Buffer', data: Array.from(bytes || []) });
const senderKeyRecordProtoToJson = (bytes) => {
    const states = [];
    for (const recordField of readProtoFields(Buffer.from(bytes))) {
        if (recordField.field !== 1) {
            continue;
        }
        const state = {
            senderKeyId: 0,
            senderChainKey: { iteration: 0, seed: bufferJson([]) },
            senderSigningKey: { public: bufferJson([]), private: bufferJson([]) },
            senderMessageKeys: []
        };
        for (const stateField of readProtoFields(recordField.value)) {
            if (stateField.field === 1) {
                state.senderKeyId = stateField.value;
            }
            else if (stateField.field === 2) {
                for (const chainField of readProtoFields(stateField.value)) {
                    if (chainField.field === 1) {
                        state.senderChainKey.iteration = chainField.value;
                    }
                    else if (chainField.field === 2) {
                        state.senderChainKey.seed = bufferJson(chainField.value);
                    }
                }
            }
            else if (stateField.field === 3) {
                for (const signingField of readProtoFields(stateField.value)) {
                    if (signingField.field === 1) {
                        state.senderSigningKey.public = bufferJson(signingField.value);
                    }
                    else if (signingField.field === 2) {
                        state.senderSigningKey.private = bufferJson(signingField.value);
                    }
                }
            }
            else if (stateField.field === 4) {
                const messageKey = { iteration: 0, seed: bufferJson([]) };
                for (const messageField of readProtoFields(stateField.value)) {
                    if (messageField.field === 1) {
                        messageKey.iteration = messageField.value;
                    }
                    else if (messageField.field === 2) {
                        messageKey.seed = bufferJson(messageField.value);
                    }
                }
                state.senderMessageKeys.push(messageKey);
            }
        }
        states.push(state);
    }
    return Buffer.from(JSON.stringify(states), 'utf-8');
};

const b64ToBytes = (value) => new Uint8Array(Buffer.from(value, 'base64'));
const bytesToB64 = (value) => Buffer.from(value).toString('base64');
const sessionJsonToLegacy = (data) => ({
    sessions: Object.entries(data?._sessions || {}).map(([indexKey, entry]) => ({
        indexKey: b64ToBytes(indexKey),
        session: {
            registrationId: entry.registrationId,
            ratchet: {
                keyPair: {
                    public: b64ToBytes(entry.currentRatchet.ephemeralKeyPair.pubKey),
                    private: b64ToBytes(entry.currentRatchet.ephemeralKeyPair.privKey)
                },
                lastRemoteEphemeralKey: b64ToBytes(entry.currentRatchet.lastRemoteEphemeralKey),
                previousCounter: entry.currentRatchet.previousCounter,
                rootKey: b64ToBytes(entry.currentRatchet.rootKey)
            },
            index: {
                baseKey: b64ToBytes(entry.indexInfo.baseKey),
                baseKeyRole: entry.indexInfo.baseKeyType,
                closedTimestamp: entry.indexInfo.closed,
                usedAtMs: entry.indexInfo.used,
                createdAtMs: entry.indexInfo.created,
                remoteIdentityKey: b64ToBytes(entry.indexInfo.remoteIdentityKey)
            },
            chains: Object.entries(entry._chains || {}).map(([ratchetKey, chain]) => ({
                ratchetKey: b64ToBytes(ratchetKey),
                role: chain.chainType,
                chainKey: {
                    counter: chain.chainKey.counter,
                    key: chain.chainKey.key ? b64ToBytes(chain.chainKey.key) : undefined
                },
                messageKeys: Object.entries(chain.messageKeys || {}).map(([index, seed]) => ({
                    index: Number(index),
                    seed: b64ToBytes(seed)
                }))
            })),
            pendingPreKey: entry.pendingPreKey ? {
                preKeyId: entry.pendingPreKey.preKeyId,
                signedPreKeyId: entry.pendingPreKey.signedKeyId,
                baseKey: b64ToBytes(entry.pendingPreKey.baseKey)
            } : undefined
        }
    }))
});
const legacyToSessionJson = (record) => ({
    _sessions: Object.fromEntries((record?.sessions || []).map(({ indexKey, session }) => [bytesToB64(indexKey), {
        registrationId: session.registrationId,
        currentRatchet: {
            ephemeralKeyPair: {
                pubKey: bytesToB64(session.ratchet.keyPair.public),
                privKey: bytesToB64(session.ratchet.keyPair.private)
            },
            lastRemoteEphemeralKey: bytesToB64(session.ratchet.lastRemoteEphemeralKey),
            previousCounter: session.ratchet.previousCounter,
            rootKey: bytesToB64(session.ratchet.rootKey)
        },
        indexInfo: {
            baseKey: bytesToB64(session.index.baseKey),
            baseKeyType: session.index.baseKeyRole,
            closed: session.index.closedTimestamp,
            used: session.index.usedAtMs,
            created: session.index.createdAtMs,
            remoteIdentityKey: bytesToB64(session.index.remoteIdentityKey)
        },
        _chains: Object.fromEntries((session.chains || []).map((chain) => [bytesToB64(chain.ratchetKey), {
            chainKey: {
                counter: chain.chainKey.counter,
                key: chain.chainKey.key ? bytesToB64(chain.chainKey.key) : undefined
            },
            chainType: chain.role,
            messageKeys: Object.fromEntries((chain.messageKeys || []).map((messageKey) => [messageKey.index, bytesToB64(messageKey.seed)]))
        }])),
        ...(session.pendingPreKey ? {
            pendingPreKey: {
                ...(session.pendingPreKey.preKeyId !== undefined ? { preKeyId: session.pendingPreKey.preKeyId } : {}),
                signedKeyId: session.pendingPreKey.signedPreKeyId,
                baseKey: bytesToB64(session.pendingPreKey.baseKey)
            }
        } : {})
    }])),
    version: 'v1'
});
const isBytes = (value, length) => value instanceof Uint8Array && (length === undefined || value.length === length);
const validateSnapshot = (snapshot) => {
    if (!snapshot || !isBytes(snapshot.identity?.public, 33) || !isBytes(snapshot.identity?.private, 32)) {
        throw new Error('invalid snapshot identity');
    }
    if (!Number.isInteger(snapshot.registrationId)) {
        throw new Error('invalid snapshot registrationId');
    }
    if (snapshot.peerIdentity !== undefined && !isBytes(snapshot.peerIdentity, 33)) {
        throw new Error('invalid snapshot peerIdentity');
    }
    for (const preKey of snapshot.preKeys || []) {
        if (!Number.isInteger(preKey.id) || !isBytes(preKey.keyPair?.public, 33) || !isBytes(preKey.keyPair?.private, 32)) {
            throw new Error('invalid snapshot preKey');
        }
    }
    for (const signedPreKey of snapshot.signedPreKeys || []) {
        if (!Number.isInteger(signedPreKey.id) || !isBytes(signedPreKey.keyPair?.public, 33) || !isBytes(signedPreKey.keyPair?.private, 32) || !isBytes(signedPreKey.signature, 64)) {
            throw new Error('invalid snapshot signedPreKey');
        }
    }
    for (const { indexKey, session } of snapshot.legacySession?.record?.sessions || []) {
        if (!isBytes(indexKey) || !Number.isInteger(session?.registrationId) || !isBytes(session?.ratchet?.keyPair?.public, 33) || !isBytes(session?.ratchet?.keyPair?.private, 32) || !isBytes(session?.ratchet?.rootKey, 32) || !isBytes(session?.index?.baseKey, 33) || !isBytes(session?.index?.remoteIdentityKey, 33) || !Array.isArray(session?.chains)) {
            throw new Error('invalid snapshot legacy session');
        }
    }
    return snapshot;
};
export function makeLibSignalRepository(auth, logger, pnToLIDFunc) {
    const lidMapping = new LIDMappingStore(auth.keys, logger, pnToLIDFunc);
    const usernameMapping = new UsernameMappingStore(auth.keys, logger);
    const storage = signalStorage(auth, lidMapping);
    const parsedKeys = auth.keys;
    const migratedSessionCache = new LRUCache({
        ttl: 3 * 24 * 60 * 60 * 1000,
        ttlAutopurge: true,
        updateAgeOnGet: true
    });
    const rustStorage = {
        loadSession: async () => undefined,
        storeSession: async () => {},
        loadSenderKey: async (keyId) => {
            const { [keyId]: key } = await auth.keys.get('sender-key', [keyId]);
            return key ? new Uint8Array(key) : undefined;
        },
        storeSenderKey: async (keyId, record) => {
            await auth.keys.set({ 'sender-key': { [keyId]: senderKeyRecordProtoToJson(record) } });
        },
        getOurIdentity: () => storage.getOurIdentity(),
        getOurRegistrationId: () => storage.getOurRegistrationId(),
        isTrustedIdentity: async () => true,
        loadPreKey: async () => undefined,
        removePreKey: async () => {},
        loadSignedPreKey: async () => undefined
    };
    const rustSenderKeyName = (senderName) => new RustSenderKeyName(senderName.getGroupId(), new RustProtocolAddress(senderName.getSender().id, senderName.getSender().deviceId));
    const rustGroupCipher = (senderName) => new RustGroupCipher(rustStorage, senderName.getGroupId(), new RustProtocolAddress(senderName.getSender().id, senderName.getSender().deviceId));
    const tryRustGroup = async (operation, fallback) => {
        try {
            return await operation();
        }
        catch (error) {
            logger.warn({ error: error.message }, 'rust group cipher failed, falling back to js group cipher');
            return fallback();
        }
    };
    const ensureSenderKeyAndCreateSkdm = async (group, meId) => {
        const senderName = jidToSignalSenderKeyName(group, meId);
        const senderNameStr = senderName.toString();
        const { [senderNameStr]: senderKey } = await auth.keys.get('sender-key', [senderNameStr]);
        if (!senderKey) {
            await storage.storeSenderKey(senderName, new SenderKeyRecord());
        }
        const skdm = await new GroupSessionBuilder(storage).create(senderName);
        return { senderName, skdm };
    };

    const buildSnapshot = async (addr, preKeyId) => {
        const wireJid = await storage.resolveAddress(addr.toString());
        const { [wireJid]: sessionData } = await auth.keys.get('session', [wireJid]);
        const { [wireJid]: peerIdentity } = await auth.keys.get('identity-key', [wireJid]);
        const preKeys = [];
        if (preKeyId !== undefined && preKeyId !== null) {
            const { [String(preKeyId)]: preKey } = await auth.keys.get('pre-key', [String(preKeyId)]);
            if (preKey) {
                preKeys.push({
                    id: preKeyId,
                    keyPair: {
                        public: new Uint8Array(generateSignalPubKey(preKey.public)),
                        private: new Uint8Array(preKey.private)
                    }
                });
            }
        }
        const snapshot = {
            identity: {
                public: new Uint8Array(generateSignalPubKey(auth.creds.signedIdentityKey.public)),
                private: new Uint8Array(auth.creds.signedIdentityKey.private)
            },
            registrationId: auth.creds.registrationId,
            legacySession: sessionData ? { record: sessionJsonToLegacy(sessionData) } : undefined,
            projectLegacySession: true,
            peerIdentity: peerIdentity ? new Uint8Array(peerIdentity) : undefined,
            preKeys,
            signedPreKeys: [{
                id: auth.creds.signedPreKey.keyId,
                keyPair: {
                    public: new Uint8Array(generateSignalPubKey(auth.creds.signedPreKey.keyPair.public)),
                    private: new Uint8Array(auth.creds.signedPreKey.keyPair.private)
                },
                signature: new Uint8Array(auth.creds.signedPreKey.signature)
            }]
        };
        return { wireJid, snapshot: validateSnapshot(snapshot) };
    };
    const applyChanges = async (wireJid, changes) => {
        if (!changes) {
            return;
        }
        const update = {};
        if (changes.sessionCleared) {
            update.session = { [wireJid]: null };
        }
        else if (changes.legacySession) {
            update.session = { [wireJid]: legacyToSessionJson(changes.legacySession.record) };
        }
        if (changes.identity) {
            update['identity-key'] = { [wireJid]: Buffer.from(changes.identity) };
        }
        if (changes.removedPreKeyId !== undefined && changes.removedPreKeyId !== null) {
            update['pre-key'] = { [changes.removedPreKeyId]: null };
        }
        if (Object.keys(update).length) {
            await auth.keys.set(update);
        }
    };
    const trySnapshot = async (operation, fallback) => {
        try {
            return await operation();
        }
        catch (error) {
            logger.warn({ error: error?.message || String(error) }, 'rust snapshot cipher failed, falling back to js signal cipher');
            return fallback();
        }
    };
    const repository = {
        decryptGroupMessage({ group, authorJid, msg }) {
            const senderName = jidToSignalSenderKeyName(group, authorJid);
            return parsedKeys.transaction(async () => {
                return tryRustGroup(async () => Buffer.from(await rustGroupCipher(senderName).decrypt(msg)), () => new GroupCipher(storage, senderName).decrypt(msg));
            }, group);
        },
        async processSenderKeyDistributionMessage({ item, authorJid }) {
            const builder = new GroupSessionBuilder(storage);
            if (!item.groupId) {
                throw new Error('Group ID is required for sender key distribution message');
            }
            const senderName = jidToSignalSenderKeyName(item.groupId, authorJid);
            const senderMsg = new SenderKeyDistributionMessage(null, null, null, null, item.axolotlSenderKeyDistributionMessage);
            const senderNameStr = senderName.toString();
            const { [senderNameStr]: senderKey } = await auth.keys.get('sender-key', [senderNameStr]);
            if (!senderKey) {
                await storage.storeSenderKey(senderName, new SenderKeyRecord());
            }
            return parsedKeys.transaction(async () => {
                return tryRustGroup(async () => {
                    const rustSkdm = RustSenderKeyDistributionMessage.deserialize(item.axolotlSenderKeyDistributionMessage);
                    await new RustGroupSessionBuilder(rustStorage).process(rustSenderKeyName(senderName), rustSkdm);
                }, async () => {
                    const { [senderNameStr]: senderKey } = await auth.keys.get('sender-key', [senderNameStr]);
                    if (!senderKey) {
                        await storage.storeSenderKey(senderName, new SenderKeyRecord());
                    }
                    await builder.process(senderName, senderMsg);
                });
            }, item.groupId);
        },
        async decryptMessage({ jid, type, ciphertext }) {
            const addr = jidToSignalProtocolAddress(jid);
            return parsedKeys.transaction(async () => {
                return trySnapshot(async () => {
                    let preKeyId;
                    if (type === 'pkmsg') {
                        preKeyId = PreKeyWhisperMessage.decode(ciphertext.slice(1)).preKeyId;
                    }
                    const { wireJid, snapshot } = await buildSnapshot(addr, preKeyId);
                    const rustAddr = new RustProtocolAddress(addr.id, addr.deviceId);
                    const result = type === 'pkmsg'
                        ? await decryptPreKeyWithSnapshot(snapshot, rustAddr, new Uint8Array(ciphertext))
                        : await decryptWhisperWithSnapshot(snapshot, rustAddr, new Uint8Array(ciphertext));
                    await applyChanges(wireJid, result.changes);
                    return Buffer.from(result.plaintext);
                }, async () => {
                    const session = new libsignal.SessionCipher(storage, addr);
                    if (type === 'pkmsg') {
                        const identityKey = extractIdentityFromPkmsg(ciphertext);
                        if (identityKey) {
                            const addrStr = addr.toString();
                            const identityChanged = await storage.saveIdentity(addrStr, identityKey);
                            if (identityChanged) {
                                logger.info({ jid, addr: addrStr }, 'identity key changed or new contact, session will be re-established');
                            }
                        }
                        return session.decryptPreKeyWhisperMessage(ciphertext);
                    }
                    return session.decryptWhisperMessage(ciphertext);
                });
            }, jid);
        },
        async encryptMessage({ jid, data }) {
            const addr = jidToSignalProtocolAddress(jid);
            return parsedKeys.transaction(async () => {
                return trySnapshot(async () => {
                    const { wireJid, snapshot } = await buildSnapshot(addr);
                    if (!snapshot.legacySession?.record?.sessions?.length) {
                        throw new Error('no legacy session for snapshot encrypt');
                    }
                    const result = await encryptWithSnapshot(snapshot, new RustProtocolAddress(addr.id, addr.deviceId), new Uint8Array(data));
                    await applyChanges(wireJid, result.changes);
                    return { type: result.messageType === 3 ? 'pkmsg' : 'msg', ciphertext: Buffer.from(result.ciphertext) };
                }, async () => {
                    const cipher = new libsignal.SessionCipher(storage, addr);
                    const { type: sigType, body } = await cipher.encrypt(data);
                    const type = sigType === 3 ? 'pkmsg' : 'msg';
                    return { type, ciphertext: Buffer.from(body, 'binary') };
                });
            }, jid);
        },
        async encryptGroupMessage({ group, meId, data }) {
            return parsedKeys.transaction(async () => {
                return tryRustGroup(async () => {
                    const senderName = jidToSignalSenderKeyName(group, meId);
                    const skdm = await new RustGroupSessionBuilder(rustStorage).create(rustSenderKeyName(senderName));
                    const ciphertext = await rustGroupCipher(senderName).encrypt(data);
                    return { ciphertext: Buffer.from(ciphertext), senderKeyDistributionMessage: Buffer.from(skdm.serialize()) };
                }, async () => {
                    const { senderName, skdm } = await ensureSenderKeyAndCreateSkdm(group, meId);
                    const ciphertext = await new GroupCipher(storage, senderName).encrypt(data);
                    return { ciphertext, senderKeyDistributionMessage: skdm.serialize() };
                });
            }, group);
        },
        async getSenderKeyDistributionMessage({ group, meId }) {
            return parsedKeys.transaction(async () => {
                return tryRustGroup(async () => {
                    const senderName = jidToSignalSenderKeyName(group, meId);
                    const skdm = await new RustGroupSessionBuilder(rustStorage).create(rustSenderKeyName(senderName));
                    return Buffer.from(skdm.serialize());
                }, async () => {
                    const { skdm } = await ensureSenderKeyAndCreateSkdm(group, meId);
                    return skdm.serialize();
                });
            }, group);
        },
        async hasSenderKey({ group, meId }) {
            const senderName = jidToSignalSenderKeyName(group, meId).toString();
            const { [senderName]: key } = await auth.keys.get('sender-key', [senderName]);
            return !!key;
        },
        async rotateGroupSenderKey({ group, meIds }) {
            return parsedKeys.transaction(async () => {
                const names = [...new Set((meIds || []).filter(Boolean).map(meId => jidToSignalSenderKeyName(group, meId).toString()))];
                if (!names.length) {
                    return { rotated: 0, names };
                }
                const existing = await auth.keys.get('sender-key', names);
                const rotated = names.filter(name => existing[name]).length;
                await auth.keys.set({ 'sender-key': Object.fromEntries(names.map(name => [name, null])) });
                return { rotated, names };
            }, group);
        },
        async getSessionInfo(jid) {
            const addr = jidToSignalProtocolAddress(jid).toString();
            const session = (await storage.loadSession(addr));
            if (!session) {
                return null;
            }
            const open = session.getOpenSession?.();
            const baseKey = open?.indexInfo?.baseKey;
            const registrationId = open?.registrationId;
            if (!baseKey || typeof registrationId !== 'number') {
                return null;
            }
            return { baseKey: new Uint8Array(baseKey), registrationId };
        },
        async injectE2ESession({ jid, session }) {
            logger.trace({ jid }, 'injecting E2EE session');
            const addr = jidToSignalProtocolAddress(jid);
            return parsedKeys.transaction(async () => {
                return trySnapshot(async () => {
                    const { wireJid, snapshot } = await buildSnapshot(addr);
                    const bundle = {
                        registrationId: session.registrationId,
                        identityKey: new Uint8Array(session.identityKey),
                        preKey: session.preKey ? {
                            keyId: session.preKey.keyId,
                            publicKey: new Uint8Array(session.preKey.publicKey)
                        } : undefined,
                        signedPreKey: {
                            keyId: session.signedPreKey.keyId,
                            publicKey: new Uint8Array(session.signedPreKey.publicKey),
                            signature: new Uint8Array(session.signedPreKey.signature)
                        }
                    };
                    if (!Number.isInteger(bundle.registrationId) || !isBytes(bundle.identityKey, 33) || !isBytes(bundle.signedPreKey.publicKey, 33) || !isBytes(bundle.signedPreKey.signature, 64)) {
                        throw new Error('invalid snapshot bundle');
                    }
                    const result = await processBundleWithSnapshot(snapshot, new RustProtocolAddress(addr.id, addr.deviceId), bundle);
                    await applyChanges(wireJid, result.changes);
                    if (!result.changes?.identity) {
                        await storage.saveIdentity(addr.toString(), bundle.identityKey);
                    }
                }, async () => {
                    const cipher = new libsignal.SessionBuilder(storage, addr);
                    await cipher.initOutgoing(session);
                });
            }, jid);
        },
        jidToSignalProtocolAddress(jid) {
            return jidToSignalProtocolAddress(jid).toString();
        },

        lidMapping,
        usernameMapping,
        async validateSession(jid) {
            try {
                const addr = jidToSignalProtocolAddress(jid);
                const session = await storage.loadSession(addr.toString());
                if (!session) {
                    return { exists: false, reason: 'no session' };
                }
                if (!session.haveOpenSession()) {
                    return { exists: false, reason: 'no open session' };
                }
                return { exists: true };
            }
            catch (error) {
                return { exists: false, reason: 'validation error' };
            }
        },
        async deleteSession(jids) {
            if (!jids?.length)
                return;

            const sessionUpdates = {};
            for (const jid of jids) {
                const addr = jidToSignalProtocolAddress(jid).toString();
                let wireJid = addr;
                try {
                    wireJid = await storage.resolveAddress(addr);
                }
                catch (error) {
                    logger.debug({ error, jid }, 'failed to resolve LID address during deleteSession; deleting raw address');
                }
                sessionUpdates[wireJid] = null;
                if (wireJid !== addr) {
                    sessionUpdates[addr] = null;
                }
            }

            return parsedKeys.transaction(async () => {
                await auth.keys.set({ session: sessionUpdates });
            }, `delete-${jids.length}-sessions`);
        },
        close() {
            migratedSessionCache.clear();
            lidMapping.close();
            usernameMapping.close();
        },
        async migrateSession(fromJid, toJid) {

            if (!fromJid || (!isLidUser(toJid) && !isHostedLidUser(toJid)))
                return { migrated: 0, skipped: 0, total: 0 };

            if (!isPnUser(fromJid) && !isHostedPnUser(fromJid)) {
                return { migrated: 0, skipped: 0, total: 1 };
            }
            const { user } = jidDecode(fromJid);
            logger.debug({ fromJid }, 'bulk device migration - loading all user devices');

            const { [user]: userDevices } = await parsedKeys.get('device-list', [user]);
            if (!userDevices) {
                return { migrated: 0, skipped: 0, total: 0 };
            }
            const { device: fromDevice } = jidDecode(fromJid);
            const fromDeviceStr = fromDevice?.toString() || '0';
            if (!userDevices.includes(fromDeviceStr)) {
                userDevices.push(fromDeviceStr);
            }

            const uncachedDevices = userDevices.filter(device => {
                const deviceKey = `${user}.${device}`;
                return !migratedSessionCache.has(deviceKey);
            });

            const deviceSessionKeys = uncachedDevices.map(device => `${user}.${device}`);
            const existingSessions = await parsedKeys.get('session', deviceSessionKeys);

            const deviceJids = [];
            for (const [sessionKey, sessionData] of Object.entries(existingSessions)) {
                if (sessionData) {

                    const deviceStr = sessionKey.split('.')[1];
                    if (!deviceStr)
                        continue;
                    const deviceNum = parseInt(deviceStr);
                    let jid = deviceNum === 0 ? `${user}@s.whatsapp.net` : `${user}:${deviceNum}@s.whatsapp.net`;
                    if (deviceNum === 99) {
                        jid = `${user}:99@hosted`;
                    }
                    deviceJids.push(jid);
                }
            }
            logger.debug({
                fromJid,
                totalDevices: userDevices.length,
                devicesWithSessions: deviceJids.length,
                devices: deviceJids
            }, 'bulk device migration complete - all user devices processed');

            return parsedKeys.transaction(async () => {
                const migrationOps = deviceJids.map(jid => {
                    const lidWithDevice = transferDevice(jid, toJid);
                    const fromDecoded = jidDecode(jid);
                    const toDecoded = jidDecode(lidWithDevice);
                    return {
                        fromJid: jid,
                        toJid: lidWithDevice,
                        pnUser: fromDecoded.user,
                        lidUser: toDecoded.user,
                        deviceId: fromDecoded.device || 0,
                        fromAddr: jidToSignalProtocolAddress(jid),
                        toAddr: jidToSignalProtocolAddress(lidWithDevice)
                    };
                });
                const totalOps = migrationOps.length;
                let migratedCount = 0;

                const pnAddrStrings = Array.from(new Set(migrationOps.map(op => op.fromAddr.toString())));
                const pnSessions = await parsedKeys.get('session', pnAddrStrings);

                const sessionUpdates = {};
                for (const op of migrationOps) {
                    const pnAddrStr = op.fromAddr.toString();
                    const lidAddrStr = op.toAddr.toString();
                    const pnSession = pnSessions[pnAddrStr];
                    if (pnSession) {

                        const fromSession = libsignal.SessionRecord.deserialize(pnSession);
                        if (fromSession.haveOpenSession()) {

                            sessionUpdates[lidAddrStr] = fromSession.serialize();
                            sessionUpdates[pnAddrStr] = null;
                            migratedCount++;
                        }
                    }
                }

                if (Object.keys(sessionUpdates).length > 0) {
                    await parsedKeys.set({ session: sessionUpdates });
                    logger.debug({ migratedSessions: migratedCount }, 'bulk session migration complete');

                    for (const op of migrationOps) {
                        if (sessionUpdates[op.toAddr.toString()]) {
                            const deviceKey = `${op.pnUser}.${op.deviceId}`;
                            migratedSessionCache.set(deviceKey, true);
                        }
                    }
                }
                const skippedCount = totalOps - migratedCount;
                return { migrated: migratedCount, skipped: skippedCount, total: totalOps };
            }, `migrate-${deviceJids.length}-sessions-${jidDecode(toJid)?.user}`);
        }
    };
    return repository;
}
const jidToSignalProtocolAddress = (jid) => {
    const decoded = jidDecode(jid);
    const { user, device, server, domainType } = decoded;
    if (!user) {
        throw new Error(`JID decoded but user is empty: "${jid}" -> user: "${user}", server: "${server}", device: ${device}`);
    }
    const signalUser = domainType !== WAJIDDomains.WHATSAPP ? `${user}_${domainType}` : user;
    const finalDevice = device || 0;
    if (device === 99 && decoded.server !== 'hosted' && decoded.server !== 'hosted.lid') {
        throw new Error('Unexpected non-hosted device JID with device 99. This ID seems invalid. ID:' + jid);
    }
    return new libsignal.ProtocolAddress(signalUser, finalDevice);
};
const jidToSignalSenderKeyName = (group, user) => {
    return new SenderKeyName(group, jidToSignalProtocolAddress(user));
};
function signalStorage({ creds, keys }, lidMapping) {

    const resolveLIDSignalAddress = async (id) => {
        if (id.includes('.')) {
            const [deviceId, device] = id.split('.');
            const [user, domainType_] = deviceId.split('_');
            const domainType = parseInt(domainType_ || '0');
            if (domainType === WAJIDDomains.LID || domainType === WAJIDDomains.HOSTED_LID)
                return id;
            const pnJid = `${user}${device !== '0' ? `:${device}` : ''}@${domainType === WAJIDDomains.HOSTED ? 'hosted' : 's.whatsapp.net'}`;
            const lidForPN = await lidMapping.getLIDForPN(pnJid);
            if (lidForPN) {
                const lidAddr = jidToSignalProtocolAddress(lidForPN);
                return lidAddr.toString();
            }
        }
        return id;
    };
    return {
        resolveAddress: resolveLIDSignalAddress,
        loadSession: async (id) => {
            try {
                const wireJid = await resolveLIDSignalAddress(id);
                const { [wireJid]: sess } = await keys.get('session', [wireJid]);
                if (sess) {
                    return libsignal.SessionRecord.deserialize(sess);
                }
            }
            catch (e) {
                return null;
            }
            return null;
        },
        storeSession: async (id, session) => {
            const wireJid = await resolveLIDSignalAddress(id);
            await keys.set({ session: { [wireJid]: session.serialize() } });
        },
        isTrustedIdentity: () => {
            return true;
        },
        loadIdentityKey: async (id) => {
            const wireJid = await resolveLIDSignalAddress(id);
            const { [wireJid]: key } = await keys.get('identity-key', [wireJid]);
            return key || undefined;
        },
        saveIdentity: async (id, identityKey) => {
            const wireJid = await resolveLIDSignalAddress(id);
            const { [wireJid]: existingKey } = await keys.get('identity-key', [wireJid]);
            const keysMatch = existingKey?.length === identityKey.length && existingKey.every((byte, i) => byte === identityKey[i]);
            if (existingKey && !keysMatch) {

                await keys.set({
                    session: { [wireJid]: null },
                    'identity-key': { [wireJid]: identityKey }
                });
                return true;
            }
            if (!existingKey) {

                await keys.set({ 'identity-key': { [wireJid]: identityKey } });
                return true;
            }
            return false;
        },
        loadPreKey: async (id) => {
            const keyId = id.toString();
            const { [keyId]: key } = await keys.get('pre-key', [keyId]);
            if (key) {
                return {
                    privKey: Buffer.from(key.private),
                    pubKey: Buffer.from(key.public)
                };
            }
        },
        removePreKey: (id) => keys.set({ 'pre-key': { [id]: null } }),
        loadSignedPreKey: () => {
            const key = creds.signedPreKey;
            return {
                privKey: Buffer.from(key.keyPair.private),
                pubKey: Buffer.from(key.keyPair.public)
            };
        },
        loadSenderKey: async (senderKeyName) => {
            const keyId = senderKeyName.toString();
            const { [keyId]: key } = await keys.get('sender-key', [keyId]);
            if (key) {
                return SenderKeyRecord.deserialize(key);
            }
            return new SenderKeyRecord();
        },
        storeSenderKey: async (senderKeyName, key) => {
            const keyId = senderKeyName.toString();
            const serialized = JSON.stringify(key.serialize());
            await keys.set({ 'sender-key': { [keyId]: Buffer.from(serialized, 'utf-8') } });
        },
        getOurRegistrationId: () => creds.registrationId,
        getOurIdentity: () => {
            const { signedIdentityKey } = creds;
            return {
                privKey: Buffer.from(signedIdentityKey.private),
                pubKey: Buffer.from(generateSignalPubKey(signedIdentityKey.public))
            };
        }
    };
}

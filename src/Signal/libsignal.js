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
import { GroupCipher as RustGroupCipher, GroupSessionBuilder as RustGroupSessionBuilder, ProtocolAddress as RustProtocolAddress, SenderKeyDistributionMessage as RustSenderKeyDistributionMessage, SenderKeyName as RustSenderKeyName } from '@rexxhayanasidev/wangcap-id-bridge';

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
            }
            async function doDecrypt() {
                let result;
                switch (type) {
                    case 'pkmsg':
                        result = await session.decryptPreKeyWhisperMessage(ciphertext);
                        break;
                    case 'msg':
                        result = await session.decryptWhisperMessage(ciphertext);
                        break;
                }
                return result;
            }

            return parsedKeys.transaction(async () => {
                return await doDecrypt();
            }, jid);
        },
        async encryptMessage({ jid, data }) {
            const addr = jidToSignalProtocolAddress(jid);
            const cipher = new libsignal.SessionCipher(storage, addr);

            return parsedKeys.transaction(async () => {
                const { type: sigType, body } = await cipher.encrypt(data);
                const type = sigType === 3 ? 'pkmsg' : 'msg';
                return { type, ciphertext: Buffer.from(body, 'binary') };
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
            const cipher = new libsignal.SessionBuilder(storage, jidToSignalProtocolAddress(jid));
            return parsedKeys.transaction(async () => {

                await cipher.initOutgoing(session);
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
            if (!jids.length)
                return;

            const sessionUpdates = {};
            jids.forEach(jid => {
                const addr = jidToSignalProtocolAddress(jid);
                sessionUpdates[addr.toString()] = null;
            });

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

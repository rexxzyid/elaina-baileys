/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */

import keyedDB from '@adiwajshing/keyed-db';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { WAProto } from '../Types/index.js';
import { LabelAssociationType } from '../Types/LabelAssociation.js';
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { md5, toNumber, updateMessageWithReceipt, updateMessageWithReaction } from '../public-api.js';
import { jidDecode, jidNormalizedUser } from '../WABinary/index.js';
import { makeOrderedDictionary } from './make-ordered-dictionary.js';
import { ObjectRepository } from './object-repository.js';
import { resolvePositive, setBoundedObjectEntry, trimObjectToLimit } from '../internal/bounded.js';
export const DEFAULT_STORE_LIMITS = Object.freeze({
    maxMessagesPerChat: 5000,
    maxChats: 10000,
    maxContacts: 20000,
    maxGroupMetadata: 4096,
    maxPresences: 5000,
    maxLabelAssociations: 10000
});
export const waChatKey = (pin) => ({
    key: (c) => (pin ? (c.pinned ? '1' : '0') : '') + (c.archived ? '0' : '1') + (c.conversationTimestamp ? c.conversationTimestamp.toString(16).padStart(8, '0') : '') + c.id,
    compare: (k1, k2) => k2.localeCompare(k1)
});
export const waMessageID = (m) => m.key.id || '';
export const waLabelAssociationKey = {
    key: (la) => (la.type === LabelAssociationType.Chat ? la.chatId + la.labelId : la.chatId + la.messageId + la.labelId),
    compare: (k1, k2) => k2.localeCompare(k1)
};
const makeMessagesDictionary = (maxItems) => makeOrderedDictionary(waMessageID, { maxItems });
export const makeInMemoryStore = (config = {}) => {
    const socket = config.socket;
    const chatKey = config.chatKey || waChatKey(true);
    const labelAssociationKey = config.labelAssociationKey || waLabelAssociationKey;
    const logger = config.logger || DEFAULT_CONNECTION_CONFIG.logger.child({ stream: 'in-mem-store' });
    const limits = {
        maxMessagesPerChat: resolvePositive(config.maxMessagesPerChat, DEFAULT_STORE_LIMITS.maxMessagesPerChat, 'maxMessagesPerChat'),
        maxChats: resolvePositive(config.maxChats, DEFAULT_STORE_LIMITS.maxChats, 'maxChats'),
        maxContacts: resolvePositive(config.maxContacts, DEFAULT_STORE_LIMITS.maxContacts, 'maxContacts'),
        maxGroupMetadata: resolvePositive(config.maxGroupMetadata, DEFAULT_STORE_LIMITS.maxGroupMetadata, 'maxGroupMetadata'),
        maxPresences: resolvePositive(config.maxPresences, DEFAULT_STORE_LIMITS.maxPresences, 'maxPresences'),
        maxLabelAssociations: resolvePositive(config.maxLabelAssociations, DEFAULT_STORE_LIMITS.maxLabelAssociations, 'maxLabelAssociations')
    };
    const KeyedDB = keyedDB?.default ?? keyedDB;
    const chats = new KeyedDB(chatKey, c => c.id);
    const messages = {};
    const contacts = {};
    const groupMetadata = {};
    const presences = {};
    const placeholderAliases = new Map();
    const notePlaceholderAlias = (id, params) => {
        if (!id || !Array.isArray(params)) return;
        for (const param of params) {
            if (typeof param === 'string' && /^3EB0[0-9A-F]+$/i.test(param) && param !== id) {
                placeholderAliases.set(id, param);
                placeholderAliases.set(param, id);
                while (placeholderAliases.size > limits.maxMessagesPerChat * 2) {
                    placeholderAliases.delete(placeholderAliases.keys().next().value);
                }
            }
        }
    };
    const findMessageById = (id) => {
        const ids = [id, placeholderAliases.get(id)].filter(Boolean);
        for (const candidate of ids) {
            for (const jid of Object.keys(messages)) {
                const found = messages[jid]?.get(candidate);
                if (found) return found;
            }
        }
        return undefined;
    };
    const state = { connection: 'close' };
    const labels = new ObjectRepository();
    const labelAssociations = new KeyedDB(labelAssociationKey, labelAssociationKey.key);
    const trimChats = () => {
        while (chats.length > limits.maxChats) {
            chats.deleteById(chats.last.id);
        }
    };
    const assertMessageList = (jid) => {
        if (!messages[jid]) {
            messages[jid] = makeMessagesDictionary(limits.maxMessagesPerChat);
        }
        return messages[jid];
    };
    const contactsUpsert = (newContacts) => {
        const oldContacts = new Set(Object.keys(contacts));
        for (const contact of newContacts) {
            oldContacts.delete(contact.id);
            contacts[contact.id] = Object.assign(contacts[contact.id] || {}, contact);
        }
        trimObjectToLimit(contacts, limits.maxContacts);
        return oldContacts;
    };
    const labelsUpsert = (newLabels) => {
        for (const label of newLabels) {
            labels.upsertById(label.id, label);
        }
    };

    const bindings = [];
    const bind = (ev) => {
        const on = (event, handler) => {
            ev.on(event, handler);
            bindings.push(() => ev.off(event, handler));
        };
        on('connection.update', update => {
            Object.assign(state, update);
        });
        on('messaging-history.set', ({ chats: newChats, contacts: newContacts, messages: newMessages, isLatest, syncType }) => {
            if (syncType === WAProto.HistorySync.HistorySyncType.ON_DEMAND) {
                return;

            }
            if (isLatest) {
                chats.clear();
                for (const id in messages) {
                    delete messages[id];
                }
            }
            const chatsAdded = chats.insertIfAbsent(...newChats).length;
            trimChats();
            logger.debug({ chatsAdded }, 'synced chats');
            const oldContacts = contactsUpsert(newContacts);
            if (isLatest) {
                for (const jid of oldContacts) {
                    delete contacts[jid];
                }
            }
            logger.debug({ deletedContacts: isLatest ? oldContacts.size : 0, newContacts }, 'synced contacts');
            for (const msg of newMessages) {
                const jid = msg.key.remoteJidAlt || msg.key.remoteJid;
                const list = assertMessageList(jid);
                list.upsert(msg, 'prepend');
            }
            logger.debug({ messages: newMessages.length }, 'synced messages');
        });
        on('contacts.upsert', contacts => {
            contactsUpsert(contacts);
        });
        on('contacts.update', async (updates) => {
            var _a;
            for (const update of updates) {
                let contact;
                if (contacts[update.id]) {
                    contact = contacts[update.id];
                }
                else {
                    const contactHashes = await Promise.all(Object.keys(contacts).map(async (contactId) => {
                        const { user } = jidDecode(contactId);
                        return [contactId, (await md5(Buffer.from(user + 'WA_ADD_NOTIF', 'utf8'))).toString('base64').slice(0, 3)];
                    }));
                    contact = contacts[((_a = contactHashes.find(([, b]) => b === update.id)) === null || _a === void 0 ? void 0 : _a[0]) || ''];
                }
                if (contact) {
                    if (update.imgUrl === 'changed') {
                        contact.imgUrl = socket ? await (socket === null || socket === void 0 ? void 0 : socket.profilePictureUrl(contact.id)) : undefined;
                    }
                    else if (update.imgUrl === 'removed') {
                        delete contact.imgUrl;
                    }
                }
                else {
                    return logger.debug({ update }, 'got update for non-existant contact');
                }
                Object.assign(contacts[contact.id], contact);
            }
        });
        on('chats.upsert', newChats => {
            chats.upsert(...newChats);
            trimChats();
        });
        on('chats.update', updates => {
            for (let update of updates) {
                const result = chats.update(update.id, chat => {
                    if (update.unreadCount > 0) {
                        update = { ...update };
                        update.unreadCount = (chat.unreadCount || 0) + update.unreadCount;
                    }
                    Object.assign(chat, update);
                });
                if (!result) {
                    logger.debug({ update }, 'got update for non-existant chat');
                }
            }
        });
        on('labels.edit', (label) => {
            if (label.deleted) {
                return labels.deleteById(label.id);
            }

            if (labels.count() < 20) {
                return labels.upsertById(label.id, label);
            }
            logger.error('Labels count exceed');
        });
        on('labels.association', ({ type, association }) => {
            switch (type) {
                case 'add':
                    labelAssociations.upsert(association);
                    while (labelAssociations.length > limits.maxLabelAssociations) {
                        labelAssociations.delete(labelAssociations.last);
                    }
                    break;
                case 'remove':
                    labelAssociations.delete(association);
                    break;
                default:
                    console.error(`unknown operation type [${type}]`);
            }
        });
        on('presence.update', ({ id, presences: update }) => {
            setBoundedObjectEntry(presences, id, presences[id] || {}, limits.maxPresences);
            Object.assign(presences[id], update);
        });
        on('chats.delete', deletions => {
            for (const item of deletions) {
                if (chats.get(item)) {
                    chats.deleteById(item);
                }
            }
        });
        on('messages.upsert', ({ messages: newMessages, type }) => {
            switch (type) {
                case 'append':
                case 'notify':
                    for (const msg of newMessages) {
                        const jid = jidNormalizedUser(msg.key.remoteJidAlt || msg.key.remoteJid);
                        const list = assertMessageList(jid);
                        notePlaceholderAlias(msg.key.id, msg.messageStubParameters);
                        list.upsert(msg, 'append');
                        if (type === 'notify' && !chats.get(jid)) {
                            ev.emit('chats.upsert', [
                                {
                                    id: jid,
                                    conversationTimestamp: toNumber(msg.messageTimestamp),
                                    unreadCount: 1
                                }
                            ]);
                        }
                    }
                    break;
            }
        });
        on('messages.update', updates => {
            var _a;
            for (const { update, key } of updates) {
                const list = assertMessageList(jidNormalizedUser(key.remoteJid));
                if (update === null || update === void 0 ? void 0 : update.status) {
                    const listStatus = (_a = list.get(key.id)) === null || _a === void 0 ? void 0 : _a.status;
                    if (listStatus && (update === null || update === void 0 ? void 0 : update.status) <= listStatus) {
                        logger.debug({ update, storedStatus: listStatus }, 'status stored newer then update');
                        delete update.status;
                        logger.debug({ update }, 'new update object');
                    }
                }
                notePlaceholderAlias(key.id, update?.messageStubParameters);
                const result = list.updateAssign(key.id, update);
                if (!result) {
                    logger.debug({ update }, 'got update for non-existent message');
                }
            }
        });
        on('messages.delete', item => {
            if ('all' in item) {
                const list = messages[item.jid];
                list === null || list === void 0 ? void 0 : list.clear();
                delete messages[item.jid];
            }
            else {
                const jid = item.keys[0].remoteJidAlt || item.keys[0].remoteJid;
                const list = messages[jid];
                if (list) {
                    const idSet = new Set(item.keys.map(k => k.id));
                    list.filter(m => !idSet.has(m.key.id));
                    if (!list.array.length) {
                        delete messages[jid];
                    }
                }
            }
        });
        on('groups.update', updates => {
            for (const update of updates) {
                const id = update.id;
                if (groupMetadata[id]) {
                    Object.assign(groupMetadata[id], update);
                }
                else {
                    logger.debug({ update }, 'got update for non-existant group metadata');
                }
            }
        });
        on('group-participants.update', ({ id, participants, action }) => {
            const metadata = groupMetadata[id];
            if (metadata) {
                switch (action) {
                    case 'add':
                        metadata.participants.push(...participants.map(participant => ({ id: participant.id, phoneNumber: participant.phoneNumber, admin: participant.admin })));
                        break;
                    case 'demote':
                    case 'promote':
                        for (const participant of metadata.participants) {
                            for (const participantData of participants) {
                                if (participantData.id === participant.id || participantData.phoneNumber === participant.phoneNumber) {
                                    participant.admin = action === 'promote' && 'admin';
                                }
                            }
                        }
                        break;
                    case 'remove':
                        const removeSet = new Set();
                        for (const p of participants) {
                            if (p.id)
                                removeSet.add(p.id);
                            if (p.phoneNumber)
                                removeSet.add(p.phoneNumber);
                        }
                        metadata.participants = metadata.participants.reduce((acc, p) => {
                            if (!removeSet.has(p.id) && !removeSet.has(p.phoneNumber))
                                acc.push(p);
                            return acc;
                        }, []);
                        break;
                }
            }
        });
        on('message-receipt.update', updates => {
            for (const { key, receipt } of updates) {
                const obj = messages[key.remoteJidAlt || key.remoteJid];
                const msg = obj === null || obj === void 0 ? void 0 : obj.get(key.id);
                if (msg) {
                    updateMessageWithReceipt(msg, receipt);
                }
            }
        });
        on('messages.reaction', (reactions) => {
            for (const { key, reaction } of reactions) {
                const obj = messages[key.remoteJidAlt || key.remoteJid];
                const msg = obj === null || obj === void 0 ? void 0 : obj.get(key.id);
                if (msg) {
                    updateMessageWithReaction(msg, reaction);
                }
            }
        });
        return () => {
            for (const off of bindings.splice(0)) {
                off();
            }
        };
    };
    const close = () => {
        for (const off of bindings.splice(0)) {
            off();
        }
        chats.clear();
        for (const jid of Object.keys(messages)) {
            delete messages[jid];
        }
        for (const key of Object.keys(contacts)) {
            delete contacts[key];
        }
        for (const key of Object.keys(groupMetadata)) {
            delete groupMetadata[key];
        }
        for (const key of Object.keys(presences)) {
            delete presences[key];
        }
        placeholderAliases.clear();
        labels.entityMap.clear();
        labelAssociations.clear();
    };
    const toJSON = () => ({
        chats,
        contacts,
        messages,
        labels,
        labelAssociations
    });
    const fromJSON = (json) => {
        chats.upsert(...json.chats);
        trimChats();
        labelAssociations.upsert(...json.labelAssociations || []);
        while (labelAssociations.length > limits.maxLabelAssociations) {
            labelAssociations.delete(labelAssociations.last);
        }
        contactsUpsert(Object.values(json.contacts));
        labelsUpsert(Object.values(json.labels || {}));
        for (const jid in json.messages) {
            const list = assertMessageList(jid);
            for (const msg of json.messages[jid]) {
                list.upsert(WAProto.WebMessageInfo.fromObject(msg), 'append');
            }
        }
    };
    return {
        chats,
        limits,
        contacts,
        messages,
        groupMetadata,
        state,
        presences,
        labels,
        labelAssociations,
        bind,
        close,

        loadMessages: async (jid, count, cursor) => {
            const list = assertMessageList(jid);
            const mode = !cursor || 'before' in cursor ? 'before' : 'after';
            const cursorKey = !!cursor ? ('before' in cursor ? cursor.before : cursor.after) : undefined;
            const cursorValue = cursorKey ? list.get(cursorKey.id) : undefined;
            let messages;
            if (list && mode === 'before' && (!cursorKey || cursorValue)) {
                if (cursorValue) {
                    const msgIdx = list.array.findIndex(m => m.key.id === (cursorKey === null || cursorKey === void 0 ? void 0 : cursorKey.id));
                    messages = list.array.slice(0, msgIdx);
                }
                else {
                    messages = list.array;
                }
                const diff = count - messages.length;
                if (diff < 0) {
                    messages = messages.slice(-count);
                }
            }
            else {
                messages = [];
            }
            return messages;
        },

        getLabels: () => {
            return labels;
        },

        getChatLabels: (chatId) => {
            return labelAssociations.filter((la) => la.chatId === chatId).all();
        },

        getMessageLabels: (messageId) => {
            const associations = labelAssociations
                .filter((la) => la.messageId === messageId)
                .all();
            return associations.map(({ labelId }) => labelId);
        },
        loadMessage: async (jid, id) => messages[jid]?.get(id) || messages[jid]?.get(placeholderAliases.get(id)) || findMessageById(id),
        loadMessageById: async (id) => findMessageById(id),
        mostRecentMessage: async (jid) => {
            var _a;
            const message = (_a = messages[jid]) === null || _a === void 0 ? void 0 : _a.array.slice(-1)[0];
            return message;
        },
        fetchImageUrl: async (jid, sock) => {
            const contact = contacts[jid];
            if (!contact) {
                return sock === null || sock === void 0 ? void 0 : sock.profilePictureUrl(jid);
            }
            if (typeof contact.imgUrl === 'undefined') {
                contact.imgUrl = await (sock === null || sock === void 0 ? void 0 : sock.profilePictureUrl(jid));
            }
            return contact.imgUrl;
        },
        fetchGroupMetadata: async (jid, sock) => {
            if (!groupMetadata[jid]) {
                const metadata = await (sock === null || sock === void 0 ? void 0 : sock.groupMetadata(jid));
                if (metadata) {
                    setBoundedObjectEntry(groupMetadata, jid, metadata, limits.maxGroupMetadata);
                }
            }
            return groupMetadata[jid];
        },
        fetchMessageReceipts: async ({ remoteJid, id }) => {
            const list = messages[remoteJid];
            const msg = list === null || list === void 0 ? void 0 : list.get(id);
            return msg === null || msg === void 0 ? void 0 : msg.userReceipt;
        },
        toJSON,
        fromJSON,
        writeToFile: (path) => {
            writeFileSync(path, JSON.stringify(toJSON()));
        },
        readFromFile: (path) => {
            if (existsSync(path)) {
                logger.debug({ path }, 'reading from file');
                const jsonStr = readFileSync(path, { encoding: 'utf-8' });
                const json = JSON.parse(jsonStr);
                fromJSON(json);
            }
        }
    };
};

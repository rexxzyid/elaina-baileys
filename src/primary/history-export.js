/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { deflateSync } from 'zlib';
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';

export const INLINE_MAX = 64 * 1024;
export const HISTORY_SYNC_NOTIFICATION = 5;

const toWebMessage = (chat, entry, order) => {
    const message = entry.message || {};
    return {
        key: {
            remoteJid: chat.id,
            fromMe: entry.fromMe,
            id: entry.id,
            participant: entry.participant || undefined
        },
        message,
        messageTimestamp: entry.messageTimestamp,
        messageOrderId: order,
        status: 4,
        pushName: entry.pushName || undefined
    };
};

export const buildHistorySnapshot = (messageStore, pushNames = []) => {
    if (!messageStore || typeof messageStore.snapshot !== 'function') {
        throw new Boom('buildHistorySnapshot needs a message store with snapshot()', { statusCode: 400 });
    }
    return messageStore.snapshot(pushNames);
};

export const encodeHistorySyncBlob = (snapshot, { syncType = 0, chunkOrder = 0, progress = 100 } = {}) => {
    const conversations = [];
    for (const chat of snapshot.chats || []) {
        if (!chat.id) continue;
        const records = snapshot.records?.[chat.id] || chat.messages || [];
        const messages = records
            .filter(entry => entry && !entry.revoked)
            .map((entry, index) => ({
                message: toWebMessage(chat, entry, index + 1),
                msgOrderId: index + 1
            }));
        if (!messages.length && !(chat.conversationTimestamp > 0)) continue;
        conversations.push({
            id: chat.id,
            conversationTimestamp: chat.conversationTimestamp || messages[messages.length - 1]?.message?.messageTimestamp || 0,
            lastMsgTimestamp: chat.conversationTimestamp || messages[messages.length - 1]?.message?.messageTimestamp || 0,
            unreadCount: chat.unreadCount || 0,
            messages,
            pnJid: chat.pnJid || undefined,
            lidJid: chat.lidJid || undefined
        });
    }
    const pushnames = (snapshot.pushNames || []).map(p => ({ id: p.id, pushname: p.pushname || p.name || '' }));
    const mappings = (snapshot.chats || [])
        .filter(c => c.pnJid && c.lidJid)
        .map(c => ({ pnJid: c.pnJid, lidJid: c.lidJid }));
    const sync = proto.HistorySync.fromObject({
        syncType,
        conversations,
        chunkOrder,
        progress,
        pushnames,
        phoneNumberToLidMappings: mappings
    });
    return deflateSync(proto.HistorySync.encode(sync).finish());
};

export const buildHistoryExport = (messageStore, options = {}) => {
    const snapshot = buildHistorySnapshot(messageStore, options.pushNames || []);
    const blob = encodeHistorySyncBlob(snapshot, options);
    const inline = blob.length <= INLINE_MAX;
    return {
        blob,
        inline,
        bytes: blob.length,
        counts: {
            chats: snapshot.chats.length,
            messages: Object.values(snapshot.records).reduce((n, list) => n + list.length, 0)
        }
    };
};

export const buildHistorySyncNotification = (blob, { requestId = `hist-${Date.now()}` } = {}) => {
    if (!Buffer.isBuffer(blob)) {
        throw new Boom('buildHistorySyncNotification expects a deflated HistorySync Buffer', { statusCode: 400 });
    }
    const notification = proto.Message.HistorySyncNotification.fromObject({
        fileSha256: Buffer.alloc(32),
        fileLength: blob.length,
        syncType: proto.Message.HistorySyncType.INITIAL_BOOTSTRAP,
        initialHistBootstrapInlinePayload: blob,
        originalMessageId: requestId
    });
    const message = proto.Message.fromObject({
        protocolMessage: {
            type: HISTORY_SYNC_NOTIFICATION,
            historySyncNotification: notification
        }
    });
    return { notification, message, blob };
};

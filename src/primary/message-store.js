/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import fs from 'fs';
import path from 'path';

/* Primary message store adapted from whalibmob (MIT, Kunboruto20). */
export class PrimaryMessageStore {
    constructor(filePath, options = {}) {
        this.filePath = filePath || null;
        this.maxPerChat = options.maxPerChat ?? 100;
        this.maxTotal = options.maxTotal ?? 20000;
        this.chats = new Map();
        this.total = 0;
        this.origin = options.origin || 'enabled';
        this.losses = [];
        if (filePath) this._load();
    }

    _load() {
        try {
            const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
            for (const chat of parsed.chats || []) {
                this.chats.set(chat.id, { id: chat.id, messages: chat.messages || [] });
            }
            this.total = parsed.total || 0;
            this.origin = parsed.origin || this.origin;
            this.losses = parsed.losses || [];
        }
        catch (error) {
            if (error?.code !== 'ENOENT') throw error;
        }
    }

    _save() {
        if (!this.filePath) return;
        fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
        const data = {
            origin: this.origin,
            total: this.total,
            losses: this.losses,
            chats: [...this.chats.values()]
        };
        const tmp = `${this.filePath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(data), { mode: 0o600 });
        fs.renameSync(tmp, this.filePath);
    }

    _trimChat(chat) {
        while (chat.messages.length > this.maxPerChat) {
            chat.messages.shift();
            this.total--;
        }
    }

    _trimTotal() {
        while (this.total > this.maxTotal) {
            let oldest = null;
            for (const chat of this.chats.values()) {
                const first = chat.messages[0];
                if (!first) continue;
                if (!oldest || (first.messageTimestamp || 0) < (oldest.first.messageTimestamp || 0)) {
                    oldest = { chat, first };
                }
            }
            if (!oldest) break;
            oldest.chat.messages.shift();
            this.total--;
            if (!oldest.chat.messages.length) this.chats.delete(oldest.chat.id);
        }
    }

    append(record) {
        const chatId = record.chatId || record.key?.remoteJid;
        if (!chatId) return;
        const entry = {
            id: record.id || record.key?.id || `${Date.now()}`,
            fromMe: Boolean(record.fromMe ?? record.key?.fromMe),
            participant: record.participant || record.key?.participant || null,
            messageTimestamp: Number(record.messageTimestamp || record.timestamp || Math.floor(Date.now() / 1000)),
            pushName: record.pushName || null,
            message: record.message || record.raw?.message || null,
            raw: record.raw || null,
            revoked: Boolean(record.revoked)
        };
        let chat = this.chats.get(chatId);
        if (!chat) {
            chat = { id: chatId, messages: [] };
            this.chats.set(chatId, chat);
        }
        chat.messages.push(entry);
        this.total++;
        this._trimChat(chat);
        this._trimTotal();
        this._save();
        return entry;
    }

    revoke(chatId, id) {
        const chat = this.chats.get(chatId);
        if (!chat) return false;
        const msg = chat.messages.find(m => m.id === id);
        if (!msg) return false;
        msg.revoked = true;
        msg.message = null;
        this._save();
        return true;
    }

    getMessages(chatId) {
        return (this.chats.get(chatId)?.messages || []).filter(m => !m.revoked);
    }

    listChats() {
        return [...this.chats.values()].filter(c => c.messages.some(m => !m.revoked)).map(c => {
            const messages = c.messages.filter(m => !m.revoked);
            const last = messages[messages.length - 1];
            return {
                id: c.id,
                conversationTimestamp: last?.messageTimestamp || 0,
                messages
            };
        });
    }

    snapshot(pushNames = []) {
        return {
            chats: this.listChats().map(chat => ({
                id: chat.id,
                conversationTimestamp: chat.conversationTimestamp,
                unreadCount: 0,
                messages: chat.messages
            })),
            records: Object.fromEntries(this.listChats().map(chat => [chat.id, chat.messages])),
            pushNames
        };
    }

    flush() {
        this._save();
    }
}

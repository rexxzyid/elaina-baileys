/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { createHash } from 'node:crypto';
import { downloadContentFromMessage } from './messages-media.js';
import { downloadMediaMessage, extractMessageContent, normalizeMessageContent } from './messages.js';

const DEFAULT_TTL = 60 * 60 * 1000;
const STORE_LIMIT = 3000;
const VIEW_ONCE_KEYS = new Set(['viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension']);
const CONTAINER_KEYS = new Set([
    'ephemeralMessage',
    'documentWithCaptionMessage',
    'deviceSentMessage',
    'editedMessage',
    'associatedChildMessage'
]);
const MEDIA_TYPES = {
    imageMessage: 'image',
    videoMessage: 'video',
    ptvMessage: 'video',
    audioMessage: 'audio',
    stickerMessage: 'sticker',
    documentMessage: 'document'
};
const silentLogger = {
    level: 'silent',
    info() {},
    error() {},
    warn() {},
    debug() {},
    trace() {},
    child() {
        return silentLogger;
    }
};

const toBuffer = value => {
    if (!value) return undefined;
    if (Buffer.isBuffer(value)) return value;
    if (value instanceof Uint8Array) return Buffer.from(value);
    if (typeof value === 'string') return Buffer.from(value, 'base64');
    if (value?.type === 'Buffer' && Array.isArray(value.data)) return Buffer.from(value.data);
    if (typeof value === 'object') {
        const keys = Object.keys(value);
        if (keys.length && keys.every(key => /^\d+$/.test(key))) {
            return Buffer.from(keys.sort((a, b) => Number(a) - Number(b)).map(key => Number(value[key])));
        }
    }
    return undefined;
};

const hashBuffer = value => {
    const buffer = toBuffer(value);
    return buffer?.length ? createHash('sha256').update(buffer).digest('hex') : '';
};

const clone = (value, depth = 0) => {
    if (!value || typeof value !== 'object' || depth > 12) return value;
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) return Buffer.from(value);
    if (Array.isArray(value)) return value.map(item => clone(item, depth + 1));
    const output = {};
    for (const key of Object.keys(value)) {
        if (key.startsWith('$') || key === '__rvoRaw') continue;
        output[key] = clone(value[key], depth + 1);
    }
    return output;
};

const rawContent = input => input?.__rvoRaw || input?.message || input?.msg || input?.fakeObj?.message || input;

const normalizeNode = input => {
    if (!input || typeof input !== 'object') return input;
    return normalizeMessageContent(input) || input;
};

const inspectViewOnce = (input, wrappers, depth = 0) => {
    if (!input || typeof input !== 'object' || depth > 10) return false;
    let found = false;
    for (const key of VIEW_ONCE_KEYS) {
        if (input[key]?.message) {
            found = true;
            wrappers.push(key);
            if (inspectViewOnce(input[key].message, wrappers, depth + 1)) found = true;
        }
    }
    for (const key of CONTAINER_KEYS) {
        if (input[key]?.message && inspectViewOnce(input[key].message, wrappers, depth + 1)) found = true;
    }
    return found;
};

const parse = input => {
    const raw = rawContent(input);
    const wrappers = [];
    let isViewOnce = input?.key?.isViewOnce === true || input?.isViewOnce === true || inspectViewOnce(raw, wrappers);
    let content = normalizeNode(raw);
    for (let depth = 0; content && typeof content === 'object' && depth < 10; depth++) {
        const viewOnceKey = Object.keys(content).find(key => VIEW_ONCE_KEYS.has(key) && content[key]?.message);
        if (viewOnceKey) {
            isViewOnce = true;
            wrappers.push(viewOnceKey);
            content = normalizeNode(content[viewOnceKey].message);
            continue;
        }
        const containerKey = Object.keys(content).find(key => CONTAINER_KEYS.has(key) && content[key]?.message);
        if (containerKey) {
            content = normalizeNode(content[containerKey].message);
            continue;
        }
        break;
    }
    const extracted = extractMessageContent(content) || content;
    if (!extracted || typeof extracted !== 'object') {
        return { content: null, type: null, body: null, isViewOnce, wrappers, hasKeys: false };
    }
    if (typeof extracted.conversation === 'string') {
        return {
            content: extracted,
            type: 'conversation',
            body: extracted.conversation,
            isViewOnce,
            wrappers,
            hasKeys: true
        };
    }
    const type = Object.keys(extracted).find(key =>
        key.endsWith('Message') && key !== 'senderKeyDistributionMessage' && key !== 'messageContextInfo'
    ) || null;
    const body = type ? extracted[type] : null;
    if (body && typeof body === 'object' && (body.viewOnce === true || body.viewOnce === 1)) {
        isViewOnce = true;
    }
    const hasKeys = Boolean(body && typeof body === 'object' && body.mediaKey && (body.directPath || body.url));
    return { content: extracted, type, body, isViewOnce, wrappers, hasKeys };
};

const findContextInfo = (input, visited = new Set(), depth = 0) => {
    if (!input || typeof input !== 'object' || depth > 8 || visited.has(input)) return null;
    visited.add(input);
    if (input.contextInfo && typeof input.contextInfo === 'object' &&
        (input.contextInfo.stanzaId || input.contextInfo.quotedMessage)) {
        return input.contextInfo;
    }
    for (const key of Object.keys(input)) {
        if (key.startsWith('$') || key === 'quoted' || key === 'conn' || key === 'sock') continue;
        const found = findContextInfo(input[key], visited, depth + 1);
        if (found) return found;
    }
    return null;
};

const quotedKey = input => {
    const context = input?.msg?.contextInfo || input?.contextInfo || findContextInfo(input?.message);
    if (context?.stanzaId) {
        return {
            id: context.stanzaId,
            remoteJid: context.remoteJid || input?.chat || input?.key?.remoteJid,
            participant: context.participant,
            fromMe: false
        };
    }
    return input?.quoted?.fakeObj?.key || input?.quoted?.key || input?.key || null;
};

const cacheKey = input => {
    const key = quotedKey(input);
    return key?.id ? `${key.remoteJid || input?.chat || ''}:${key.id}` : null;
};

const jidVariants = jid => {
    if (!jid || typeof jid !== 'string') return [];
    const [user, server] = jid.split('@');
    if (!server || server === 'g.us' || server === 'broadcast' || server === 'newsletter') return [jid];
    const number = user.split(':')[0];
    return [...new Set([jid, `${number}@s.whatsapp.net`, `${number}@lid`])];
};

const metadata = input => ({
    sender: input?.sender || input?.key?.participant || null,
    chat: input?.chat || input?.key?.remoteJid || null
});

const prepareMedia = media => {
    const clean = { ...media };
    for (const key of ['mediaKey', 'fileEncSha256', 'fileSha256']) {
        const buffer = toBuffer(media?.[key]);
        if (buffer) clean[key] = buffer;
    }
    return clean;
};

const bufferFromStream = async stream => {
    const chunks = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
};

export class ExtracViewOnceMessageTYPE {
    #cache = new Map();
    #records = new Map();
    #hashes = new Map();
    #thumbnails = new Map();
    #bindings = new WeakMap();
    #stores;
    #download;
    #mediaDownload;
    #logger;
    #client;
    #ttl;

    constructor(options = {}) {
        this.#ttl = options.ttl ?? DEFAULT_TTL;
        this.#stores = options.stores || [];
        this.#download = options.download || downloadContentFromMessage;
        this.#mediaDownload = options.mediaDownload || downloadMediaMessage;
        this.#logger = options.logger || silentLogger;
        this.#client = options.client || null;
    }

    #trim() {
        for (const [map, limit] of [[this.#records, STORE_LIMIT], [this.#hashes, STORE_LIMIT], [this.#thumbnails, STORE_LIMIT]]) {
            while (map.size > limit) map.delete(map.keys().next().value);
        }
    }

    #save(input, key = quotedKey(input), timestamp = input?.messageTimestamp) {
        if (!input || typeof input !== 'object' || input?.key?.fromMe) return null;
        const source = rawContent(input);
        if (!source || typeof source !== 'object') return null;
        const parsed = parse(source);
        if (!parsed.type || (!parsed.isViewOnce && !parsed.hasKeys)) return null;
        const id = key?.id || null;
        const existing = id ? this.#records.get(id) : null;
        if (existing && existing.parsed.hasKeys && !parsed.hasKeys) return existing;
        const record = {
            id,
            key: clone(key),
            message: clone(source),
            parsed,
            ...metadata(input),
            messageTimestamp: Number(timestamp || Math.floor(Date.now() / 1000)),
            cachedAt: Date.now()
        };
        if (id) this.#records.set(id, record);
        if (parsed.hasKeys) {
            const fileHash = toBuffer(parsed.body?.fileSha256);
            if (fileHash?.length) this.#hashes.set(fileHash.toString('hex'), record);
            const thumbnailHash = hashBuffer(parsed.body?.jpegThumbnail);
            if (thumbnailHash) this.#thumbnails.set(thumbnailHash, record);
        }
        this.#trim();
        return record;
    }

    capture(input) {
        return this.#save(input);
    }

    bind(client) {
        if (!client?.ev || this.#bindings.has(client)) return () => this.unbind(client);
        this.#client = client;
        const upsert = payload => {
            for (const message of payload?.messages || []) this.#save(message);
        };
        const update = updates => {
            for (const item of updates || []) {
                if (item?.update?.message) {
                    this.#save({ key: item.key, message: item.update.message }, item.key);
                }
            }
        };
        const listen = typeof client.ev.prependListener === 'function'
            ? client.ev.prependListener.bind(client.ev)
            : client.ev.on.bind(client.ev);
        listen('messages.upsert', upsert);
        listen('messages.update', update);
        this.#bindings.set(client, { upsert, update });
        return () => this.unbind(client);
    }

    unbind(client) {
        const handlers = client && this.#bindings.get(client);
        if (!handlers) return;
        client.ev.off('messages.upsert', handlers.upsert);
        client.ev.off('messages.update', handlers.update);
        this.#bindings.delete(client);
        if (this.#client === client) this.#client = null;
    }

    async #attemptMedia(node, mediaType, protoKey, key) {
        let firstError;
        try {
            const buffer = await bufferFromStream(await this.#download(node, mediaType));
            if (buffer.length) return buffer;
        }
        catch (error) {
            firstError = error;
        }
        const synthetic = {
            key: key || { remoteJid: 'status@broadcast', id: 'rvo', fromMe: false },
            message: { [protoKey]: node }
        };
        try {
            const buffer = await this.#mediaDownload(synthetic, 'buffer', {}, {
                logger: this.#logger,
                reuploadRequest: this.#client?.updateMediaMessage
            });
            if (Buffer.isBuffer(buffer) && buffer.length) return buffer;
            throw new Error('Downloaded view-once media is empty');
        }
        catch (error) {
            throw firstError || error;
        }
    }

    async #downloadMedia(parsed, key) {
        const mediaType = MEDIA_TYPES[parsed.type];
        const protoKey = parsed.type === 'ptvMessage' ? 'videoMessage' : parsed.type;
        const node = prepareMedia(parsed.body);
        try {
            return await this.#attemptMedia(node, mediaType, protoKey, key);
        }
        catch (firstError) {
            if (typeof this.#client?.updateMediaMessage === 'function' && key?.id) {
                try {
                    const refreshed = await this.#client.updateMediaMessage({
                        key,
                        message: { [protoKey]: node }
                    });
                    const refreshedNode = refreshed?.message?.[protoKey];
                    if (refreshedNode) {
                        return await this.#attemptMedia(prepareMedia(refreshedNode), mediaType, protoKey, key);
                    }
                }
                catch {}
            }
            throw firstError;
        }
    }

    async #read(candidate) {
        const parsed = candidate.parsed || parse(candidate.message);
        const info = {
            sender: candidate.sender ?? metadata({ ...candidate.message, key: candidate.key || candidate.message?.key }).sender,
            chat: candidate.chat ?? metadata({ ...candidate.message, key: candidate.key || candidate.message?.key }).chat
        };
        if (parsed.type === 'conversation' || parsed.type === 'extendedTextMessage') {
            const text = parsed.type === 'conversation' ? parsed.body : parsed.body?.text || parsed.body?.caption || '';
            if (!text) throw new Error('View-once text is empty');
            return { mediaType: 'text', text, ...info };
        }
        if (parsed.type in MEDIA_TYPES) {
            const buffer = await this.#downloadMedia(parsed, candidate.key);
            return {
                mediaType: MEDIA_TYPES[parsed.type],
                buffer,
                mimetype: parsed.body?.mimetype || undefined,
                caption: parsed.body?.caption || '',
                ptv: parsed.type === 'ptvMessage' || undefined,
                ptt: parsed.type === 'audioMessage' ? Boolean(parsed.body?.ptt) : undefined,
                fileName: parsed.type === 'documentMessage'
                    ? parsed.body?.fileName || `viewonce-${Date.now()}`
                    : undefined,
                source: candidate.source,
                ...info
            };
        }
        if (parsed.content && parsed.type) {
            const content = clone(parsed.content);
            if (content[parsed.type] && typeof content[parsed.type] === 'object') {
                delete content[parsed.type].viewOnce;
            }
            return { mediaType: 'message', messageType: parsed.type, content, source: candidate.source, ...info };
        }
        throw new Error('View-once payload is unavailable or unsupported');
    }

    #rememberBuffer(input, result) {
        const key = cacheKey(input);
        if (key) this.#cache.set(key, { ...result, cachedAt: Date.now() });
    }

    async cacheIncoming(input) {
        const parsed = parse(input);
        if (!parsed.isViewOnce || input?.key?.fromMe) return null;
        const record = this.#save(input);
        const result = await this.#read({
            message: record?.message || rawContent(input),
            key: record?.key || quotedKey(input),
            parsed: record?.parsed || parsed,
            sender: record?.sender ?? input?.sender,
            chat: record?.chat ?? input?.chat,
            source: 'incoming'
        });
        this.#rememberBuffer(input, result);
        return result;
    }

    get(input) {
        const key = cacheKey(input);
        if (!key) return null;
        const entry = this.#cache.get(key);
        if (!entry) return null;
        if (Date.now() - entry.cachedAt >= this.#ttl) {
            this.#cache.delete(key);
            return null;
        }
        return entry;
    }

    async #external(id, jids) {
        const results = [];
        for (const store of this.#stores) {
            for (const jid of jids) {
                try {
                    const value = await store?.loadMessage?.(id, jid);
                    if (value) results.push(value);
                }
                catch {}
            }
            try {
                const value = await store?.loadMessageById?.(id);
                if (value) results.push(value);
            }
            catch {}
        }
        return results;
    }

    async #candidates(input) {
        const candidates = [];
        const seen = new Set();
        const push = (message, key, source, parsed, info = {}) => {
            if (!message || typeof message !== 'object' || seen.has(message)) return;
            seen.add(message);
            candidates.push({ message, key: key || message.key || quotedKey(input), source, parsed: parsed || parse(message), ...info });
        };
        const key = quotedKey(input);
        const id = key?.id;
        const record = id && this.#records.get(id);
        if (record && Date.now() - record.cachedAt < this.#ttl) {
            push(record.message, record.key, 'id', record.parsed, { sender: record.sender, chat: record.chat });
        }
        const jids = [...new Set([
            input?.chat,
            key?.remoteJid,
            key?.participant,
            input?.sender,
            input?.quoted?.chat,
            input?.quoted?.key?.remoteJid,
            input?.quoted?.sender
        ].flatMap(jidVariants))];
        if (id) {
            for (const external of await this.#external(id, jids)) push(external, external.key || key, 'store');
        }
        const previews = [
            input?.quoted?.fakeObj?.message,
            input?.msg?.contextInfo?.quotedMessage,
            input?.contextInfo?.quotedMessage,
            findContextInfo(input?.message)?.quotedMessage,
            rawContent(input)
        ].filter(value => value && typeof value === 'object');
        for (const preview of previews) {
            const parsed = parse(preview);
            const fileHash = toBuffer(parsed.body?.fileSha256);
            const byHash = fileHash?.length && this.#hashes.get(fileHash.toString('hex'));
            if (byHash && Date.now() - byHash.cachedAt < this.#ttl) {
                push(byHash.message, byHash.key, 'fileSha256', byHash.parsed, { sender: byHash.sender, chat: byHash.chat });
            }
            const thumbHash = hashBuffer(parsed.body?.jpegThumbnail);
            const byThumbnail = thumbHash && this.#thumbnails.get(thumbHash);
            if (byThumbnail && Date.now() - byThumbnail.cachedAt < this.#ttl) {
                push(byThumbnail.message, byThumbnail.key, 'thumbnailHash', byThumbnail.parsed, { sender: byThumbnail.sender, chat: byThumbnail.chat });
            }
        }
        for (const preview of previews) push(preview, key, 'quoted');
        return candidates;
    }

    async extract(input) {
        const cached = this.get(input);
        if (cached) return cached;
        const candidates = await this.#candidates(input);
        const valid = candidates.filter(candidate => candidate.parsed.type);
        if (!valid.length) throw new Error('View-once payload is unavailable or unsupported');
        if (!valid.some(candidate => candidate.parsed.isViewOnce)) throw new Error('Message is not view-once');
        const downloadable = valid.filter(candidate =>
            candidate.parsed.type in MEDIA_TYPES && (candidate.parsed.body?.directPath || candidate.parsed.body?.url)
        );
        const unavailableMedia = valid.filter(candidate =>
            candidate.parsed.type in MEDIA_TYPES && !candidate.parsed.body?.directPath && !candidate.parsed.body?.url
        );
        let lastError;
        for (const candidate of downloadable) {
            try {
                const result = await this.#read(candidate);
                this.#rememberBuffer(input, result);
                return result;
            }
            catch (error) {
                lastError = error;
            }
        }
        if (!downloadable.length && !unavailableMedia.length) {
            for (const candidate of valid) {
                if (candidate.parsed.type in MEDIA_TYPES) continue;
                try {
                    const result = await this.#read(candidate);
                    this.#rememberBuffer(input, result);
                    return result;
                }
                catch (error) {
                    lastError = error;
                }
            }
        }
        const thumbnail = valid.map(candidate => toBuffer(candidate.parsed.body?.jpegThumbnail)).find(Boolean);
        if (thumbnail?.length) {
            return {
                mediaType: 'image',
                buffer: thumbnail,
                mimetype: 'image/jpeg',
                caption: 'Thumbnail fallback: full view-once media is unavailable.',
                thumbnail: true,
                ...metadata(input)
            };
        }
        throw lastError || new Error('View-once payload is unavailable or unsupported');
    }

    prune() {
        const now = Date.now();
        for (const [key, entry] of this.#cache) {
            if (now - entry.cachedAt >= this.#ttl) this.#cache.delete(key);
        }
        for (const [key, record] of this.#records) {
            if (now - record.cachedAt >= this.#ttl) this.#records.delete(key);
        }
        for (const map of [this.#hashes, this.#thumbnails]) {
            for (const [key, record] of map) {
                if (now - record.cachedAt >= this.#ttl) map.delete(key);
            }
        }
    }

    clear() {
        this.#cache.clear();
        this.#records.clear();
        this.#hashes.clear();
        this.#thumbnails.clear();
    }
}

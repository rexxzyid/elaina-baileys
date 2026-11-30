/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { downloadContentFromMessage } from './messages-media.js';

const DEFAULT_TTL = 60 * 60 * 1000;
const WRAPPERS = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'associatedChildMessage'
];
const MEDIA_TYPES = {
    imageMessage: 'image',
    videoMessage: 'video',
    audioMessage: 'audio'
};

const messageContent = input => input?.message || input?.msg || input;

const unwrap = input => {
    let content = messageContent(input);
    let depth = 0;
    while (content && depth < 10) {
        const wrapper = WRAPPERS.find(key => content[key]?.message);
        if (!wrapper) {
            break;
        }
        content = content[wrapper].message;
        depth += 1;
    }
    return content;
};

const isViewOnce = input => {
    if (!input || typeof input !== 'object') {
        return false;
    }
    if (input.key?.isViewOnce === true || input.isViewOnce === true) {
        return true;
    }
    const content = messageContent(input);
    if (!content || typeof content !== 'object') {
        return false;
    }
    if (content.viewOnceMessage || content.viewOnceMessageV2 || content.viewOnceMessageV2Extension) {
        return true;
    }
    if (content.ephemeralMessage?.message) {
        return isViewOnce(content.ephemeralMessage.message);
    }
    const unwrapped = unwrap(content);
    return Object.keys(MEDIA_TYPES).some(key => {
        const value = unwrapped?.[key]?.viewOnce;
        return value === true || value === 1;
    }) || unwrapped?.extendedTextMessage?.viewOnce === true || unwrapped?.extendedTextMessage?.viewOnce === 1;
};

const cacheKey = input => {
    const id = input?.key?.id;
    if (!id) {
        return null;
    }
    return `${input.key?.remoteJid || input.chat || ''}:${id}`;
};

const metadata = input => ({
    sender: input?.sender || input?.key?.participant || null,
    chat: input?.chat || input?.key?.remoteJid || null
});

const bufferFromStream = async stream => {
    const chunks = [];
    for await (const chunk of stream) {
        chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
};

export class ExtracViewOnceMessageTYPE {
    #cache = new Map();
    #download;
    #ttl;

    constructor(options = {}) {
        this.#ttl = options.ttl ?? DEFAULT_TTL;
        this.#download = options.download || downloadContentFromMessage;
    }

    async #read(input) {
        const content = unwrap(input);
        const info = metadata(input);
        const text = content?.conversation || content?.extendedTextMessage?.text;
        if (text) {
            return { mediaType: 'text', text, ...info };
        }
        const type = Object.keys(MEDIA_TYPES).find(key => content?.[key]);
        if (!type) {
            throw new Error('View-once payload is unavailable or unsupported');
        }
        const node = content[type];
        if (!node.directPath && !node.url) {
            throw new Error('View-once media has no directPath or URL');
        }
        const mediaType = MEDIA_TYPES[type];
        const stream = await this.#download(node, mediaType);
        const buffer = await bufferFromStream(stream);
        return {
            mediaType,
            buffer,
            mimetype: node.mimetype || undefined,
            caption: node.caption || '',
            ...info
        };
    }

    async cacheIncoming(input) {
        if (!isViewOnce(input) || input?.key?.fromMe) {
            return null;
        }
        const result = await this.#read(input);
        const key = cacheKey(input);
        if (key) {
            this.#cache.set(key, { ...result, cachedAt: Date.now() });
        }
        return result;
    }

    get(input) {
        const key = cacheKey(input);
        if (!key) {
            return null;
        }
        const entry = this.#cache.get(key);
        if (!entry) {
            return null;
        }
        if (Date.now() - entry.cachedAt >= this.#ttl) {
            this.#cache.delete(key);
            return null;
        }
        return entry;
    }

    async extract(input) {
        const cached = this.get(input);
        if (cached) {
            return cached;
        }
        if (!isViewOnce(input)) {
            throw new Error('Message is not view-once');
        }
        return this.#read(input);
    }

    prune() {
        const now = Date.now();
        for (const [key, entry] of this.#cache) {
            if (now - entry.cachedAt >= this.#ttl) {
                this.#cache.delete(key);
            }
        }
    }

    clear() {
        this.#cache.clear();
    }
}

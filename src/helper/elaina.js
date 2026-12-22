const DEFAULT_ENDPOINT = 'https://helper.rexxhayanasi.cv/helper-elaina';
const DEFAULT_TIMEOUT_MS = 75000;
const MAX_PROMPT_LENGTH = 12000;
const MAX_CONTEXT_LENGTH = 4000;
const MAX_PAYLOAD_NODES = 700;
const MAX_PAYLOAD_DEPTH = 14;
const MAX_PAYLOAD_STRING = 1200;
const MAX_ROOT_KEYS = 100;
const MAX_TIMEOUT_MS = 2147483647;
const SENSITIVE_KEY = /(mediaKey|fileEncSha256|fileSha256|directPath|url|token|secret|password|cookie|auth|session|private|publicKey|identityKey|signedPreKey|preKey|senderKey|deviceListMetadata|reportingToken|messageSecret|encPayload|encIv)/i;
const ID_KEY = /(remoteJid|participant|author|sender|jid|lid|phone|number|stanzaId|messageId|keyId|id)$/i;
const WRAPPER_KEYS = new Set(['ephemeralMessage', 'viewOnceMessage', 'viewOnceMessageV2', 'viewOnceMessageV2Extension', 'documentWithCaptionMessage', 'botForwardedMessage', 'albumMessage', 'associatedChildMessage', 'futureProofMessage', 'deviceSentMessage', 'editedMessage', 'protocolMessage', 'senderKeyDistributionMessage', 'messageContextInfo']);
const TEXT_KEYS = new Set(['conversation', 'text', 'caption', 'title', 'description', 'displayText', 'display_text', 'name', 'body', 'footer', 'selectedDisplayText', 'selectedId']);
function redactText(value) {
    return String(value)
        .replace(/\b\d{8,16}(?::\d+)?@(s\.whatsapp\.net|lid|g\.us|newsletter|broadcast)\b/g, '[jid]')
        .replace(/\b\d{8,16}\b/g, '[nomor]')
        .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => {
            try {
                return `[url:${new URL(url).hostname}]`;
            }
            catch {
                return '[url]';
            }
        })
        .replace(/(authorization|token|secret|password|cookie|api[_-]?key)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]');
}
function truncateText(value, limit = MAX_PAYLOAD_STRING) {
    const text = redactText(value);
    return text.length > limit ? `${text.slice(0, limit)}…[dipotong ${text.length - limit} karakter]` : text;
}
function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Uint8Array) && !(value instanceof Date);
}
function dissectValue(value, state, depth, key = '') {
    state.nodes += 1;
    if (state.nodes > MAX_PAYLOAD_NODES) {
        state.truncated = true;
        return '[batas node payload tercapai]';
    }
    if (depth > MAX_PAYLOAD_DEPTH) {
        state.truncated = true;
        return '[batas kedalaman payload tercapai]';
    }
    if (value === null || value === undefined || typeof value === 'boolean' || typeof value === 'number')
        return value ?? null;
    if (typeof value === 'bigint')
        return value.toString();
    if (typeof value === 'string') {
        if (SENSITIVE_KEY.test(key))
            return `[redacted:${value.length} karakter]`;
        if (ID_KEY.test(key) && /\d{8,}/.test(value))
            return '[id-redacted]';
        return truncateText(value);
    }
    if (value instanceof Uint8Array)
        return { __type: 'bytes', length: value.byteLength, redacted: true };
    if (value instanceof Date)
        return value.toISOString();
    if (typeof value === 'function')
        return '[function]';
    if (typeof value !== 'object')
        return truncateText(value);
    if (state.seen.has(value))
        return '[circular]';
    if (Array.isArray(value)) {
        state.seen.add(value);
        const result = [];
        const limit = Math.min(value.length, 80);
        for (let index = 0; index < limit; index++) {
            if (state.nodes >= MAX_PAYLOAD_NODES || result.length >= MAX_PAYLOAD_NODES) {
                state.truncated = true;
                break;
            }
            result.push(dissectValue(value[index], state, depth + 1, key));
        }
        if (value.length > result.length) {
            state.truncated = true;
            result.push(`[dipotong ${value.length - result.length} item]`);
        }
        state.seen.delete(value);
        return result;
    }
    if (typeof value.toNumber === 'function' && Object.keys(value).every((name) => ['low', 'high', 'unsigned'].includes(name))) {
        try {
            return value.toNumber();
        }
        catch {
            return '[long]';
        }
    }
    state.seen.add(value);
    const result = {};
    let recorded = 0;
    for (const [name, item] of Object.entries(value)) {
        if (state.nodes >= MAX_PAYLOAD_NODES || recorded >= MAX_PAYLOAD_NODES) {
            state.truncated = true;
            break;
        }
        if (item === undefined || item === null)
            continue;
        recorded += 1;
        if (SENSITIVE_KEY.test(name)) {
            result[name] = item instanceof Uint8Array ? { __type: 'bytes', length: item.byteLength, redacted: true } : '[redacted]';
            continue;
        }
        result[name] = dissectValue(item, state, depth + 1, name);
    }
    state.seen.delete(value);
    return result;
}
function collectTypes(value, types = [], depth = 0, seen = new WeakSet()) {
    if (!isPlainObject(value) || depth > MAX_PAYLOAD_DEPTH)
        return types;
    if (seen.has(value))
        return types;
    seen.add(value);
    for (const [key, item] of Object.entries(value).slice(0, MAX_PAYLOAD_NODES)) {
        if (key !== 'message' && /(Message|conversation|reaction|poll|album|sticker|image|video|audio|document|location|contact|order|product|event|interactive|buttons|list|template|protocol|senderKeyDistribution|messageContextInfo)(V\d+|Extension)?$/i.test(key) && !types.includes(key))
            types.push(key);
        if (isPlainObject(item))
            collectTypes(item, types, depth + 1, seen);
        if (Array.isArray(item))
            item.slice(0, 20).forEach((child) => collectTypes(child, types, depth + 1, seen));
    }
    return types;
}
function collectText(value, texts = [], depth = 0, seen = new WeakSet()) {
    if (!value || typeof value !== 'object' || depth > MAX_PAYLOAD_DEPTH || texts.length >= 20)
        return texts;
    if (seen.has(value))
        return texts;
    seen.add(value);
    const entries = Array.isArray(value)
        ? value.slice(0, MAX_PAYLOAD_NODES).map((item, index) => [String(index), item])
        : Object.entries(value).slice(0, MAX_PAYLOAD_NODES);
    for (const [key, item] of entries) {
        if (!Array.isArray(value) && SENSITIVE_KEY.test(key))
            continue;
        if (TEXT_KEYS.has(key) && typeof item === 'string' && item.trim()) {
            const text = truncateText(item, 800);
            if (!texts.includes(text))
                texts.push(text);
        }
        else if (item && typeof item === 'object')
            collectText(item, texts, depth + 1, seen);
    }
    return texts;
}
export function dissectHelperPayload(input) {
    if (!input || typeof input !== 'object')
        return null;
    const message = isPlainObject(input.message) ? input.message : input;
    const key = isPlainObject(input.key) ? {
        fromMe: input.key.fromMe === true,
        remoteJidType: typeof input.key.remoteJid === 'string' ? input.key.remoteJid.split('@')[1] || 'unknown' : 'unknown',
        participantPresent: Boolean(input.key.participant),
        idPresent: Boolean(input.key.id)
    } : null;
    const state = { nodes: 0, truncated: false, seen: new WeakSet() };
    const tree = dissectValue(message, state, 0);
    const allRootKeys = isPlainObject(message) ? Object.keys(message) : [];
    const rootKeys = allRootKeys.slice(0, MAX_ROOT_KEYS);
    if (allRootKeys.length > rootKeys.length) {
        state.truncated = true;
    }
    const wrappers = allRootKeys.filter((name) => WRAPPER_KEYS.has(name));
    const types = collectTypes(message);
    return {
        kind: 'whatsapp-payload',
        version: 1,
        rootType: types.find((name) => !WRAPPER_KEYS.has(name)) || rootKeys[0] || 'unknown',
        rootKeys,
        wrappers,
        types,
        key,
        text: collectText(message),
        tree,
        nodeCount: state.nodes,
        truncated: state.truncated,
        sanitized: true
    };
}
function replyContent(answer, options) {
    if (typeof options.replyContent === 'function') {
        const content = options.replyContent(answer);
        if (!isPlainObject(content))
            throw new TypeError('replyContent harus menghasilkan object content');
        return content;
    }
    if (isPlainObject(options.replyContent))
        return options.replyContent;
    if (options.replyAs === 'document') {
        return {
            document: Buffer.from(answer),
            mimetype: 'text/plain',
            fileName: typeof options.fileName === 'string' && options.fileName ? options.fileName.slice(0, 120) : 'helper-elaina.txt',
            caption: typeof options.caption === 'string' ? options.caption.slice(0, 1024) : 'Helper Elaina'
        };
    }
    if (options.replyAs && options.replyAs !== 'text')
        throw new TypeError('replyAs hanya mendukung text atau document, gunakan replyContent untuk tipe lain');
    return { text: answer };
}
export function attachHelperElaina(sock, config = {}) {
    if (!sock || typeof sock.sendMessage !== 'function') {
        throw new TypeError('sock.sendMessage wajib tersedia');
    }
    const helperConfig = config.helperElaina && typeof config.helperElaina === 'object' ? config.helperElaina : {};
    const endpoint = helperConfig.endpoint || config.helperElainaEndpoint || DEFAULT_ENDPOINT;
    const requestedTimeout = Number(helperConfig.timeoutMs);
    const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0 && requestedTimeout <= MAX_TIMEOUT_MS
        ? requestedTimeout
        : DEFAULT_TIMEOUT_MS;
    const fetchImpl = helperConfig.fetchImpl || globalThis.fetch;
    sock.helperElaina = async (jid, prompt, options = {}) => {
        if (typeof jid !== 'string' || !jid) {
            throw new TypeError('jid wajib berupa string');
        }
        if (typeof prompt !== 'string' || !prompt.trim()) {
            throw new TypeError('prompt wajib berupa string tidak kosong');
        }
        if (prompt.length > MAX_PROMPT_LENGTH) {
            throw new RangeError(`prompt maksimal ${MAX_PROMPT_LENGTH} karakter`);
        }
        if (typeof fetchImpl !== 'function') {
            throw new TypeError('fetch tidak tersedia di runtime ini');
        }
        const explicitPayloadSource = options.payload ?? options.message ?? null;
        const includePayload = explicitPayloadSource != null
            ? options.includePayload !== false
            : options.includePayload === true;
        const payloadSource = explicitPayloadSource ?? options.quoted ?? null;
        const payload = includePayload ? dissectHelperPayload(payloadSource) : null;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        let response;
        let data;
        try {
            response = await fetchImpl(endpoint, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    prompt: prompt.trim(),
                    baileysVersion: typeof options.baileysVersion === 'string' ? options.baileysVersion.slice(0, 64) : null,
                    context: typeof options.context === 'string' ? options.context.slice(0, MAX_CONTEXT_LENGTH) : null,
                    payload
                }),
                signal: controller.signal
            });
            try {
                data = await response.json();
            }
            catch (error) {
                if (error?.name === 'AbortError' || controller.signal.aborted) {
                    throw error;
                }
                data = null;
            }
        }
        catch (error) {
            if (error?.name === 'AbortError' || controller.signal.aborted) {
                throw new Error(`helperElaina timeout setelah ${timeoutMs} ms`);
            }
            throw new Error('helperElaina gagal menghubungi API');
        }
        finally {
            clearTimeout(timer);
        }
        if (!response.ok || !data?.ok || typeof data.answer !== 'string' || !data.answer.trim()) {
            throw new Error(typeof data?.error === 'string' && data.error ? data.error : 'Helper Elaina belum bisa menjawab. Coba lagi sebentar.');
        }
        const answer = data.answer.trim();
        const refused = data.refused === true;
        if (options.send === false) {
            return { answer, refused, sent: null, payload };
        }
        const sent = await sock.sendMessage(jid, replyContent(answer, options), options.quoted ? { quoted: options.quoted } : {});
        return { answer, refused, sent, payload };
    };
    return sock;
}

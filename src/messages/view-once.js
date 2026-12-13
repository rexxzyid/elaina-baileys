/* elaina-baileys by RexxHayanasi — https://github.com/rexxzyid/elaina-baileys — @rexxhayanasidev/elaina-baileys. Credit must not be removed. See LICENSE and NOTICE.md. */
import { downloadMediaMessage, extractMessageContent, getContentType, normalizeMessageContent } from './build.js';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export const viewOnceInfo = (raw) => {
    if (!raw) return null;
    const content = normalizeMessageContent(raw) || extractMessageContent(raw) || raw;
    const type = getContentType(content);
    if (!type) return null;
    const body = content[type];
    return {
        type,
        body,
        hasMedia: !!(body && typeof body === 'object' && body.mediaKey && (body.directPath || body.url))
    };
};
export const readViewOnce = async (conn, quoted, options = {}) => {
    const store = options.store;
    const key = quoted?.key || options.key;
    const rawOf = msg => msg?.message || msg;
    let info = viewOnceInfo(rawOf(quoted));
    const fromStore = async () => {
        if (!store || !key?.id) return null;
        const found = store.loadMessage ? await store.loadMessage(key.remoteJid, key.id) : undefined;
        const byId = found || (store.loadMessageById ? await store.loadMessageById(key.id) : undefined);
        return byId ? viewOnceInfo(rawOf(byId)) : null;
    };
    if (!info?.hasMedia) {
        const stored = await fromStore();
        if (stored?.hasMedia) info = stored;
    }
    if (!info?.hasMedia && key?.id && typeof conn?.requestPlaceholderResend === 'function') {
        const requestId = await conn.requestPlaceholderResend({
            remoteJid: key.remoteJid,
            id: key.id,
            fromMe: !!key.fromMe,
            participant: key.participant
        }).catch(() => null);
        const tries = options.tries ?? 25;
        const intervalMs = options.intervalMs ?? 1200;
        for (let i = 0; i < tries && !info?.hasMedia; i++) {
            await sleep(intervalMs);
            const stored = await fromStore();
            if (stored?.hasMedia) info = stored;
            else if (requestId && store?.loadMessageById) {
                const byRequest = await store.loadMessageById(requestId);
                const candidate = byRequest ? viewOnceInfo(rawOf(byRequest)) : null;
                if (candidate?.hasMedia) info = candidate;
            }
        }
    }
    if (!info) return null;
    if (!info.hasMedia) return { ...info, buffer: null };
    const buffer = await downloadMediaMessage({ key, message: { [info.type]: info.body } }, 'buffer', {}, {
        logger: options.logger,
        reuploadRequest: conn?.updateMediaMessage
    });
    return { ...info, buffer };
};

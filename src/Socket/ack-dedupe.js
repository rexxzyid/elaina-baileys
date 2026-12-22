/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { TTLCache } from '../internal/ttl-cache.js';

export const buildAckCacheKey = (node, errorCode) => {
    const attrs = node?.attrs;
    if (!node || node.tag === 'status' || !attrs?.id || !attrs?.from) {
        return undefined;
    }
    return JSON.stringify([
        node.tag,
        attrs.id,
        attrs.from,
        attrs.participant ?? null,
        attrs.recipient ?? null,
        attrs.type ?? null,
        errorCode ?? null
    ]);
};

export const createAckSender = ({ send, onSkip, ttl = 1500 }) => {
    const sentAckCache = new TTLCache({ ttl });
    const inFlight = new Map();
    return async (node, errorCode) => {
        const ackKey = buildAckCacheKey(node, errorCode);
        if (ackKey && sentAckCache.has(ackKey)) {
            onSkip?.(node, errorCode);
            return;
        }
        if (ackKey && inFlight.has(ackKey)) {
            return inFlight.get(ackKey);
        }
        const task = Promise.resolve().then(async () => {
            try {
                await send(node, errorCode);
                if (ackKey) {
                    sentAckCache.set(ackKey, true);
                }
            }
            finally {
                if (ackKey && inFlight.get(ackKey) === task) {
                    inFlight.delete(ackKey);
                }
            }
        });
        if (ackKey) {
            inFlight.set(ackKey, task);
        }
        return task;
    };
};

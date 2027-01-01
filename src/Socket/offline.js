/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */

const DEFAULT_MAX_OFFLINE_NODES = 10000;

export function makeOfflineNodeProcessor(nodeProcessorMap, deps, batchSize = 10, maxNodes = DEFAULT_MAX_OFFLINE_NODES) {
    const nodes = [];
    const seen = new Map();
    const limit = Number.isFinite(maxNodes) && maxNodes > 0 ? Math.floor(maxNodes) : DEFAULT_MAX_OFFLINE_NODES;
    const seenLimit = Math.max(limit, 10000);
    let isProcessing = false;
    let active;
    const start = () => {
        if (isProcessing) {
            return active;
        }
        isProcessing = true;
        active = (async () => {
            let processedInBatch = 0;
            try {
                while (nodes.length) {
                    if (!deps.isWsOpen()) {
                        break;
                    }
                    const { type, node } = nodes.shift();
                    const nodeProcessor = nodeProcessorMap.get(type);
                    if (!nodeProcessor) {
                        deps.onUnexpectedError(new Error(`unknown offline node type: ${type}`), 'processing offline node');
                        continue;
                    }
                    try {
                        await nodeProcessor(node);
                    }
                    catch (err) {
                        deps.onUnexpectedError(err, `processing offline ${type}`);
                    }
                    processedInBatch++;
                    if (processedInBatch >= batchSize) {
                        processedInBatch = 0;
                        await deps.yieldToEventLoop();
                    }
                }
            }
            finally {
                isProcessing = false;
                active = undefined;
            }
        })().catch(error => deps.onUnexpectedError(error, 'processing offline nodes'));
        return active;
    };
    const enqueue = (type, node) => {
        const attrs = node?.attrs || {};
        const dedupeKey = attrs.id ? [type, attrs.id, attrs.from || '', attrs.participant || '', attrs.recipient || ''].join('\0') : undefined;
        if (dedupeKey && seen.has(dedupeKey)) {
            return false;
        }
        if (dedupeKey) {
            seen.set(dedupeKey, Date.now());
            while (seen.size > seenLimit) {
                seen.delete(seen.keys().next().value);
            }
        }
        nodes.push({ type, node });
        while (nodes.length > limit) {
            const dropped = nodes.shift();
            deps.onUnexpectedError(new Error('offline node queue is full'), `dropping offline ${dropped?.type}`);
        }
        start();
        return true;
    };
    const resume = () => start();
    return { enqueue, resume, pending: () => nodes.length + (isProcessing ? 1 : 0) };
}

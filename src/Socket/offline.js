/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */

export function makeOfflineNodeProcessor(nodeProcessorMap, deps, batchSize = 10) {
    const nodes = [];
    let isProcessing = false;
    const enqueue = (type, node) => {
        nodes.push({ type, node });
        if (isProcessing) {
            return;
        }
        isProcessing = true;
        const promise = async () => {
            let processedInBatch = 0;
            try {
                while (nodes.length && deps.isWsOpen()) {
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
            }
        };
        promise().catch(error => deps.onUnexpectedError(error, 'processing offline nodes'));
    };
    return { enqueue };
}

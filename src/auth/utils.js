/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { TTLCache } from '../internal/ttl-cache.js';
import { Boom } from '@hapi/boom';
import { AsyncLocalStorage } from 'async_hooks';
import { Mutex } from 'async-mutex';
import { randomBytes } from 'crypto';
import PQueue from 'p-queue';
import { DEFAULT_CACHE_TTLS } from '../Defaults/index.js';
import { Curve, signedKeyPair } from '../crypto/index.js';
import { delay, generateRegistrationId } from '../internal/generics.js';
import { PreKeyManager } from './pre-keys.js';

const txStorage = new AsyncLocalStorage();

export function makeCacheableSignalKeyStore(store, logger, _cache) {
    const cache = _cache ||
        new TTLCache({ stdTTL: DEFAULT_CACHE_TTLS.SIGNAL_STORE });

    const cacheMutex = new Mutex();
    function getUniqueId(type, id) {
        return `${type}.${id}`;
    }
    return {
        async get(type, ids) {
            return cacheMutex.runExclusive(async () => {
                const data = {};
                const idsToFetch = [];
                for (const id of ids) {
                    const item = (await cache.get(getUniqueId(type, id)));
                    if (typeof item !== 'undefined') {
                        data[id] = item;
                    }
                    else {
                        idsToFetch.push(id);
                    }
                }
                if (idsToFetch.length) {
                    logger?.trace({ items: idsToFetch.length }, 'loading from store');
                    const fetched = await store.get(type, idsToFetch);
                    for (const id of idsToFetch) {
                        const item = fetched[id];
                        if (item !== undefined && item !== null) {
                            data[id] = item;

                            await cache.set(getUniqueId(type, id), item);
                        }
                    }
                }
                return data;
            });
        },
        async set(data) {
            return cacheMutex.runExclusive(async () => {
                await store.set(data);
                let keys = 0;
                for (const type in data) {
                    for (const id in data[type]) {
                        const value = data[type][id];
                        const cacheKey = getUniqueId(type, id);
                        if (value === null || value === undefined) {
                            await cache.del(cacheKey);
                        }
                        else {
                            await cache.set(cacheKey, value);
                        }
                        keys += 1;
                    }
                }
                logger?.trace({ keys }, 'updated cache');
            });
        },
        async clear() {
            return cacheMutex.runExclusive(async () => {
                await store.clear?.();
                await cache.flushAll();
            });
        }
    };
}

export const addTransactionCapability = (state, logger, { maxCommitRetries, delayBetweenTriesMs }) => {
    const owner = Symbol('transaction-owner');
    const currentContext = () => txStorage.getStore()?.get(owner);

    const keyQueues = new Map();

    const txMutexes = new Map();
    const txMutexRefCounts = new Map();
    const txReadMutexes = new Map();
    const txReadMutexRefCounts = new Map();

    const preKeyManager = new PreKeyManager(state, logger);

    function getQueue(key) {
        if (!keyQueues.has(key)) {
            keyQueues.set(key, new PQueue({ concurrency: 1 }));
        }
        return keyQueues.get(key);
    }

    function getTxMutex(key) {
        if (!txMutexes.has(key)) {
            txMutexes.set(key, new Mutex());
            txMutexRefCounts.set(key, 0);
        }
        return txMutexes.get(key);
    }

    function getTxReadMutex(key) {
        if (!txReadMutexes.has(key)) {
            txReadMutexes.set(key, new Mutex());
            txReadMutexRefCounts.set(key, 0);
        }
        txReadMutexRefCounts.set(key, (txReadMutexRefCounts.get(key) ?? 0) + 1);
        return txReadMutexes.get(key);
    }

    function releaseTxReadMutex(key) {
        const count = (txReadMutexRefCounts.get(key) ?? 1) - 1;
        if (count > 0) {
            txReadMutexRefCounts.set(key, count);
            return;
        }
        const mutex = txReadMutexes.get(key);
        if (mutex && !mutex.isLocked()) {
            txReadMutexes.delete(key);
            txReadMutexRefCounts.delete(key);
        }
        else {
            txReadMutexRefCounts.set(key, 0);
        }
    }

    function acquireTxMutexRef(key) {
        const count = txMutexRefCounts.get(key) ?? 0;
        txMutexRefCounts.set(key, count + 1);
    }

    function releaseTxMutexRef(key) {
        const count = (txMutexRefCounts.get(key) ?? 1) - 1;
        txMutexRefCounts.set(key, count);

        if (count <= 0) {
            const mutex = txMutexes.get(key);
            if (mutex && !mutex.isLocked()) {
                txMutexes.delete(key);
                txMutexRefCounts.delete(key);
            }
        }
    }

    function isInTransaction() {
        const ctx = currentContext();
        return !!(ctx && !ctx.closed);
    }

    async function commitWithRetry(mutations) {
        if (Object.keys(mutations).length === 0) {
            logger.trace('no mutations in transaction');
            return;
        }
        logger.trace('committing transaction');
        for (let attempt = 0; attempt < maxCommitRetries; attempt++) {
            try {
                await state.set(mutations);
                logger.trace({ mutationCount: Object.keys(mutations).length }, 'committed transaction');
                return;
            }
            catch (error) {
                const retriesLeft = maxCommitRetries - attempt - 1;
                logger.warn(`failed to commit mutations, retries left=${retriesLeft}`);
                if (retriesLeft === 0) {
                    throw error;
                }
                await delay(delayBetweenTriesMs);
            }
        }
    }
    return {
        get: async (type, ids) => {
            const ctx = currentContext();
            if (!ctx || ctx.closed) {

                return state.get(type, ids);
            }

            const cached = ctx.cache[type] || {};
            const missing = ids.filter(id => !(id in cached));
            let fetched;
            if (missing.length > 0) {
                ctx.dbQueries++;
                logger.trace({ type, count: missing.length }, 'fetching missing keys in transaction');
                try {
                    fetched = await getTxReadMutex(type).runExclusive(() => state.get(type, missing));
                }
                finally {
                    releaseTxReadMutex(type);
                }

                if (!ctx.closed) {
                    ctx.cache[type] = ctx.cache[type] || {};
                    Object.assign(ctx.cache[type], fetched);
                }
            }

            const result = {};
            for (const id of ids) {
                const value = ctx.closed
                    ? (id in cached ? cached[id] : fetched?.[id])
                    : ctx.cache[type]?.[id];
                if (value !== undefined && value !== null) {
                    result[id] = value;
                }
            }
            return result;
        },
        set: async (data) => {
            const ctx = currentContext();
            if (!ctx || ctx.closed) {

                const types = Object.keys(data);

                for (const type_ of types) {
                    const type = type_;
                    if (type === 'pre-key') {
                        await preKeyManager.validateDeletions(data, type);
                    }
                }

                await Promise.all(types.map(type => {
                    const queue = getQueue(type);
                    return queue.add(async () => {
                        const typeData = { [type]: data[type] };
                        await state.set(typeData);
                    }).finally(() => {
                        if (queue.size === 0 && queue.pending === 0 && keyQueues.get(type) === queue) {
                            keyQueues.delete(type);
                        }
                    });
                }));
                return;
            }

            const { cache, mutations } = ctx;
            logger.trace({ types: Object.keys(data) }, 'caching in transaction');
            for (const key_ in data) {
                const key = key_;

                cache[key] = cache[key] || {};
                mutations[key] = mutations[key] || {};

                if (key === 'pre-key') {
                    await preKeyManager.processOperations(data, key, cache, mutations, true);
                }
                else {

                    Object.assign(cache[key], data[key]);
                    Object.assign(mutations[key], data[key]);
                }
            }
            if (ctx.closed && ctx.committed && Object.keys(mutations).length > 0) {
                await state.set(mutations);
            }
        },
        isInTransaction,
        transaction: async (work, key) => {
            const existing = currentContext();

            if (existing && !existing.closed) {
                logger.trace('reusing existing transaction context');
                return work();
            }

            const mutex = getTxMutex(key);
            acquireTxMutexRef(key);
            try {
                return await mutex.runExclusive(async () => {
                    const ctx = {
                        cache: {},
                        mutations: {},
                        dbQueries: 0,
                        closed: false,
                        committed: false
                    };
                    logger.trace('entering transaction');
                    try {
                        const contexts = new Map(txStorage.getStore());
                        contexts.set(owner, ctx);
                        const result = await txStorage.run(contexts, work);

                        await commitWithRetry(ctx.mutations);
                        ctx.committed = true;
                        logger.trace({ dbQueries: ctx.dbQueries }, 'transaction completed');
                        return result;
                    }
                    catch (error) {
                        logger.error({ error }, 'transaction failed, rolling back');
                        throw error;
                    }
                    finally {
                        ctx.closed = true;
                        ctx.cache = {};
                        ctx.mutations = {};
                    }
                });
            }
            finally {
                releaseTxMutexRef(key);
            }
        }
    };
};

export const assertMeId = (creds) => {
    const id = creds.me?.id;
    if (!id) {
        throw new Boom('Cannot proceed: socket is not authenticated yet (creds.me.id is missing)', { statusCode: 401 });
    }
    return id;
};
export const initAuthCreds = () => {
    const identityKey = Curve.generateKeyPair();
    return {
        noiseKey: Curve.generateKeyPair(),
        pairingEphemeralKeyPair: Curve.generateKeyPair(),
        signedIdentityKey: identityKey,
        signedPreKey: signedKeyPair(identityKey, 1),
        registrationId: generateRegistrationId(),
        advSecretKey: randomBytes(32).toString('base64'),
        processedHistoryMessages: [],
        historySyncProgress: { stages: {} },
        nextPreKeyId: 1,
        firstUnuploadedPreKeyId: 1,
        accountSyncCounter: 0,
        accountSettings: {
            unarchiveChats: false
        },
        registered: false,
        pairingCode: undefined,
        lastPropHash: undefined,
        serverProps: undefined,
        routingInfo: undefined,
        additionalData: undefined
    };
};

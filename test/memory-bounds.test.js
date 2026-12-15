import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { makeOrderedDictionary } from '../src/Store/make-ordered-dictionary.js';
import { makeInMemoryStore, DEFAULT_STORE_LIMITS } from '../src/Store/make-in-memory-store.js';
import { TTLCache } from '../src/internal/ttl-cache.js';
import { setBoundedMapEntry, setBoundedObjectEntry } from '../src/internal/bounded.js';
import { LIDMappingStore } from '../src/Signal/lid-mapping.js';
import { MessageRetryManager } from '../src/messages/retry.js';
import { addTransactionCapability } from '../src/auth/utils.js';

const logger = {
    trace() { },
    debug() { },
    info() { },
    warn() { },
    error() { }
};

test('ordered dictionary trims the oldest entries and keeps the index in sync', () => {
    const dictionary = makeOrderedDictionary(item => item.id, { maxItems: 3 });
    for (let index = 0; index < 6; index += 1) {
        dictionary.upsert({ id: String(index) }, 'append');
    }
    assert.deepEqual(dictionary.array.map(item => item.id), ['3', '4', '5']);
    assert.equal(dictionary.get('2'), undefined);
    assert.equal(dictionary.get('5').id, '5');
});

test('bounded helpers evict the oldest keys', () => {
    const map = new Map();
    for (let index = 0; index < 4; index += 1) {
        setBoundedMapEntry(map, index, index, 2);
    }
    assert.deepEqual([...map.keys()], [2, 3]);

    const object = {};
    for (let index = 0; index < 4; index += 1) {
        setBoundedObjectEntry(object, `k${index}`, index, 2);
    }
    assert.deepEqual(Object.keys(object), ['k2', 'k3']);
});

test('ttl cache keeps the configured maximum number of keys', () => {
    const cache = new TTLCache({ maxKeys: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    assert.equal(cache.size, 2);
    assert.equal(cache.get('a'), undefined);
    assert.equal(cache.get('c'), 3);
});

test('lid mapping cache declares a bounded maximum', () => {
    const store = new LIDMappingStore({}, logger, async () => null);
    assert.equal(store.mappingCache.max, 20000);
    store.close();
});

test('retry caches declare bounded maximums', () => {
    const manager = new MessageRetryManager(logger, 3);
    assert.equal(manager.recentMessagesMap.max, 1024);
    assert.equal(manager.sessionRecreateHistory.max, 10000);
    assert.equal(manager.retryCounters.max, 20000);
    manager.clear();
});

test('in-memory store caps messages, chats, contacts and presences', async () => {
    const ev = new EventEmitter();
    const store = makeInMemoryStore({
        logger,
        maxMessagesPerChat: 3,
        maxChats: 2,
        maxContacts: 2,
        maxPresences: 2,
        maxGroupMetadata: 2,
        maxLabelAssociations: 2
    });
    const unbind = store.bind(ev);

    const jid = 'a@s.whatsapp.net';
    ev.emit('messages.upsert', {
        type: 'notify',
        messages: Array.from({ length: 6 }, (_, index) => ({
            key: { id: `m${index}`, remoteJid: jid },
            messageTimestamp: index
        }))
    });
    assert.equal(store.messages[jid].array.length, 3);
    assert.equal(store.chats.length <= 2, true);

    for (let index = 0; index < 4; index += 1) {
        ev.emit('presence.update', { id: `p${index}`, presences: { lastKnownPresence: 'available' } });
    }
    assert.deepEqual(Object.keys(store.presences), ['p2', 'p3']);

    ev.emit('chats.upsert', [
        { id: 'c1@s.whatsapp.net' },
        { id: 'c2@s.whatsapp.net' },
        { id: 'c3@s.whatsapp.net' }
    ]);
    assert.equal(store.chats.length, 2);

    ev.emit('contacts.upsert', [
        { id: 'u1@s.whatsapp.net' },
        { id: 'u2@s.whatsapp.net' },
        { id: 'u3@s.whatsapp.net' }
    ]);
    assert.equal(Object.keys(store.contacts).length, 2);

    const socket = { groupMetadata: async jid => ({ id: jid, participants: [] }) };
    for (let index = 0; index < 4; index += 1) {
        await store.fetchGroupMetadata(`g${index}@g.us`, socket);
    }
    assert.equal(Object.keys(store.groupMetadata).length, 2);

    for (let index = 0; index < 4; index += 1) {
        ev.emit('labels.association', {
            type: 'add',
            association: { type: 'label_jid', chatId: `c${index}@s.whatsapp.net`, labelId: 'l1' }
        });
    }
    assert.equal(store.labelAssociations.length, 2);
    assert.deepEqual(store.limits, {
        maxMessagesPerChat: 3,
        maxChats: 2,
        maxContacts: 2,
        maxGroupMetadata: 2,
        maxPresences: 2,
        maxLabelAssociations: 2
    });
    assert.equal(DEFAULT_STORE_LIMITS.maxMessagesPerChat, 5000);

    unbind();
    store.close();
    assert.equal(store.chats.length, 0);
    assert.equal(Object.keys(store.messages).length, 0);
    assert.equal(Object.keys(store.presences).length, 0);
});

test('transaction context closes and drops cached state for detached async timers', async () => {
    const persisted = new Map();
    const state = {
        async get(type, ids) {
            const out = {};
            for (const id of ids) {
                const raw = persisted.get(`${type}:${id}`);
                if (raw !== undefined) {
                    out[id] = JSON.parse(raw);
                }
            }
            return out;
        },
        async set(data) {
            for (const type in data) {
                for (const id in data[type]) {
                    const value = data[type][id];
                    if (value === null || value === undefined) {
                        persisted.delete(`${type}:${id}`);
                    }
                    else {
                        persisted.set(`${type}:${id}`, JSON.stringify(value));
                    }
                }
            }
        }
    };

    const keys = addTransactionCapability(state, logger, {
        maxCommitRetries: 1,
        delayBetweenTriesMs: 1
    });

    let detachedTimer;
    let payloadRef;
    let detachedSnapshot;

    try {
        const detachedDone = new Promise((resolve, reject) => {
            keys.transaction(async () => {
                assert.equal(keys.isInTransaction(), true);
                let sessionPayload = { blob: 'x'.repeat(1024) };
                payloadRef = new WeakRef(sessionPayload);
                await keys.set({ session: { s1: sessionPayload } });
                sessionPayload = null;

                // Detached timer captures Node's AsyncContextFrame for this transaction
                detachedTimer = setTimeout(async () => {
                    try {
                        const inTxBefore = keys.isInTransaction();
                        await keys.set({ session: { s2: { ok: true } } });
                        await keys.transaction(async () => {
                            await keys.set({ session: { s3: { nested: true } } });
                        }, 'chat-detached');
                        detachedSnapshot = { inTxBefore };
                        resolve();
                    }
                    catch (err) {
                        reject(err);
                    }
                }, 15);
            }, 'chat-1').catch(reject);
        });

        await detachedDone;
        assert.equal(detachedSnapshot.inTxBefore, false);
        assert.deepEqual(await state.get('session', ['s2', 's3']), {
            s2: { ok: true },
            s3: { nested: true }
        });

        if (typeof globalThis.gc === 'function') {
            let keepAliveTimer;
            const spawnPinnedTimer = () => {
                keepAliveTimer = setTimeout(() => { }, 60_000);
            };
            try {
                await keys.transaction(async () => {
                    let ephemeral = { huge: Buffer.alloc(64 * 1024, 1) };
                    payloadRef = new WeakRef(ephemeral);
                    await keys.set({ session: { s4: ephemeral } });
                    ephemeral = null;
                    // Still-pending timer pins the AsyncContextFrame across GC
                    spawnPinnedTimer();
                }, 'chat-gc');

                for (let i = 0; i < 4; i += 1) {
                    await new Promise(r => setTimeout(r, 10));
                    globalThis.gc();
                }
                assert.equal(payloadRef.deref() === undefined, true);
            }
            finally {
                clearTimeout(keepAliveTimer);
            }
        }
    }
    finally {
        clearTimeout(detachedTimer);
    }
});

test('rolled-back transaction closes context so detached callbacks do not read stale cache', async () => {
    const persisted = { session: { a: { version: 1 } } };
    const state = {
        async get(type, ids) {
            const out = {};
            for (const id of ids) {
                if (persisted[type]?.[id] !== undefined) {
                    out[id] = persisted[type][id];
                }
            }
            return out;
        },
        async set(data) {
            for (const type in data) {
                persisted[type] = persisted[type] || {};
                Object.assign(persisted[type], data[type]);
            }
        }
    };

    const keys = addTransactionCapability(state, logger, {
        maxCommitRetries: 1,
        delayBetweenTriesMs: 1
    });

    let timer;
    try {
        let observeDetached;
        const detachedPromise = new Promise((resolve, reject) => {
            observeDetached = () => {
                timer = setTimeout(async () => {
                    try {
                        const inTx = keys.isInTransaction();
                        const read = await keys.get('session', ['a']);
                        resolve({ inTx, read });
                    }
                    catch (err) {
                        reject(err);
                    }
                }, 10);
            };
        });

        await assert.rejects(() => keys.transaction(async () => {
            await keys.set({ session: { a: { version: 999 } } });
            observeDetached();
            throw new Error('simulated rollback');
        }, 'chat-rollback'), /simulated rollback/);

        const result = await detachedPromise;
        assert.equal(result.inTx, false);
        assert.deepEqual(result.read, { a: { version: 1 } });
    }
    finally {
        clearTimeout(timer);
    }
});

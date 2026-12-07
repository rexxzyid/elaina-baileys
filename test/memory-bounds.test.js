import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { makeOrderedDictionary } from '../src/Store/make-ordered-dictionary.js';
import { makeInMemoryStore, DEFAULT_STORE_LIMITS } from '../src/Store/make-in-memory-store.js';
import { TTLCache } from '../src/internal/ttl-cache.js';
import { setBoundedMapEntry, setBoundedObjectEntry } from '../src/internal/bounded.js';
import { LIDMappingStore } from '../src/Signal/lid-mapping.js';
import { MessageRetryManager } from '../src/messages/retry.js';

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

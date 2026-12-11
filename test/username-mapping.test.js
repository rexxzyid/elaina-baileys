import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UsernameMappingStore } from '../src/Signal/username-mapping.js';
import { processContactAction } from '../src/protocol/sync-action.js';

const logger = {
    trace() {
    },
    warn() {
    }
};

const makeKeyStore = () => {
    const data = new Map();
    return {
        data,
        async get(type, ids) {
            const result = {};
            for (const id of ids) {
                const value = data.get(`${type}:${id}`);
                if (value !== undefined) {
                    result[id] = value;
                }
            }
            return result;
        },
        async set(updates) {
            for (const [type, entries] of Object.entries(updates)) {
                for (const [id, value] of Object.entries(entries)) {
                    const key = `${type}:${id}`;
                    if (value === null) {
                        data.delete(key);
                    }
                    else {
                        data.set(key, value);
                    }
                }
            }
        }
    };
};

test('username-mapping-store-and-lookup', async () => {
    const keys = makeKeyStore();
    const store = new UsernameMappingStore(keys, logger);
    await store.storeUsernameMappings([{ lid: '123:4@lid', username: '@Alice' }]);

    assert.equal(await store.getLIDForUsername('alice'), '123@lid');
    assert.equal(await store.getLIDForUsername('ALICE'), '123@lid');
    assert.equal(await store.getUsernameForLID('123:4@lid'), 'Alice');
    assert.equal(await store.getUsernameForLID('999@lid'), null);
});

test('username-mapping-survives-new-store-instance', async () => {
    const keys = makeKeyStore();
    const first = new UsernameMappingStore(keys, logger);
    await first.storeUsernameMappings([{ lid: '123@lid', username: 'Alice' }]);

    const second = new UsernameMappingStore(keys, logger);
    assert.equal(await second.getLIDForUsername('alice'), '123@lid');
    assert.deepEqual(await second.getUsernamesForLIDs(['123@lid']), [
        { lid: '123@lid', username: 'Alice' }
    ]);
});

test('username-mapping-replaces-old-username', async () => {
    const keys = makeKeyStore();
    const store = new UsernameMappingStore(keys, logger);
    await store.storeUsernameMappings([{ lid: '123@lid', username: 'alice' }]);
    await store.storeUsernameMappings([{ lid: '123@lid', username: 'alice_new' }]);

    assert.equal(await store.getLIDForUsername('alice'), null);
    assert.equal(await store.getLIDForUsername('alice_new'), '123@lid');
    assert.equal(await store.getUsernameForLID('123@lid'), 'alice_new');
});

test('username-mapping-moves-to-new-lid', async () => {
    const keys = makeKeyStore();
    const store = new UsernameMappingStore(keys, logger);
    await store.storeUsernameMappings([{ lid: '123@lid', username: 'alice' }]);
    await store.storeUsernameMappings([{ lid: '456@lid', username: 'alice' }]);

    assert.equal(await store.getLIDForUsername('alice'), '456@lid');
    assert.equal(await store.getUsernameForLID('123@lid'), null);
    assert.equal(await store.getUsernameForLID('456@lid'), 'alice');
});

test('username-mapping-batch-lookups', async () => {
    const keys = makeKeyStore();
    const store = new UsernameMappingStore(keys, logger);
    await store.storeUsernameMappings([
        { lid: '1@lid', username: 'carol' },
        { lid: '2@lid', username: 'dave' }
    ]);

    assert.deepEqual(await store.getLIDsForUsernames(['carol', 'missing', 'dave']), [
        { lid: '1@lid', username: 'carol' },
        { lid: '2@lid', username: 'dave' }
    ]);
    assert.deepEqual(await store.getUsernamesForLIDs(['1@lid', '2@lid', '3@lid']), [
        { lid: '1@lid', username: 'carol' },
        { lid: '2@lid', username: 'dave' }
    ]);
});

test('username-mapping-remove', async () => {
    const keys = makeKeyStore();
    const store = new UsernameMappingStore(keys, logger);
    await store.storeUsernameMappings([{ lid: '456@lid', username: 'alice' }]);
    await store.removeUsernameMappings(['456:2@lid']);

    assert.equal(await store.getLIDForUsername('alice'), null);
    assert.equal(await store.getUsernameForLID('456@lid'), null);
});

test('username-mapping-rejects-non-lid-and-invalid-username', async () => {
    const keys = makeKeyStore();
    const store = new UsernameMappingStore(keys, logger);
    await store.storeUsernameMappings([
        { lid: '628123@s.whatsapp.net', username: 'alice' },
        { lid: '789@lid', username: 'ab' }
    ]);

    assert.equal(await store.getLIDForUsername('alice'), null);
    assert.equal(await store.getUsernameForLID('789@lid'), null);
});

test('username-mapping-contact-sync-event', () => {
    const results = processContactAction({
        username: 'alice',
        lidJid: '123@lid',
        fullName: 'Alice'
    }, '628123@s.whatsapp.net', logger);

    assert.deepEqual(results, [
        {
            event: 'contacts.upsert',
            data: [{
                id: '628123@s.whatsapp.net',
                name: 'Alice',
                username: 'alice',
                lid: '123@lid',
                phoneNumber: '628123@s.whatsapp.net'
            }]
        },
        {
            event: 'lid-mapping.update',
            data: { lid: '123@lid', pn: '628123@s.whatsapp.net' }
        },
        {
            event: 'username-mapping.update',
            data: { lid: '123@lid', username: 'alice' }
        }
    ]);
});

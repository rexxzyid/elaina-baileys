import assert from 'node:assert/strict';
import test from 'node:test';
import { makeOfflineNodeProcessor } from '../src/Socket/offline.js';

test('offline processor drops redelivered nodes and keeps order', async () => {
    const seen = [];
    const processor = makeOfflineNodeProcessor(new Map([
        ['message', async node => { seen.push(node.attrs.id); }]
    ]), {
        isWsOpen: () => true,
        onUnexpectedError: error => { throw error; },
        yieldToEventLoop: () => Promise.resolve()
    });
    const node = id => ({ attrs: { id, from: '123@g.us', participant: '1@s.whatsapp.net' } });
    assert.equal(processor.enqueue('message', node('A')), true);
    assert.equal(processor.enqueue('message', node('A')), false);
    assert.equal(processor.enqueue('message', node('B')), true);
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.deepEqual(seen, ['A', 'B']);
    assert.equal(processor.pending(), 0);
});

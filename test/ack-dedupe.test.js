import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAckCacheKey, createAckSender } from '../src/Socket/ack-dedupe.js';

test('ack cache key membedakan participant, recipient, dan type', () => {
    const base = { tag: 'receipt', attrs: { id: 'R1', from: 'chat@g.us', participant: 'a@s.whatsapp.net' } };
    const key = buildAckCacheKey(base);
    assert.notEqual(key, buildAckCacheKey({ ...base, attrs: { ...base.attrs, participant: 'b@s.whatsapp.net' } }));
    assert.notEqual(key, buildAckCacheKey({ ...base, attrs: { ...base.attrs, recipient: 'a@s.whatsapp.net' } }));
    assert.notEqual(key, buildAckCacheKey({ ...base, attrs: { ...base.attrs, type: 'read' } }));
    assert.equal(buildAckCacheKey({ tag: 'status', attrs: { id: 'S1', from: 'status@broadcast' } }), undefined);
});

test('ack mengizinkan participant berbeda dan melewati duplikat', async () => {
    const sent = [];
    const send = createAckSender({
        send: async (node, errorCode) => {
            sent.push([node.attrs.participant, node.attrs.recipient, node.attrs.type, errorCode]);
        }
    });
    const base = { tag: 'receipt', attrs: { id: 'R1', from: 'chat@g.us', participant: 'a@s.whatsapp.net' } };
    await send(base);
    await send({ ...base, attrs: { ...base.attrs, participant: 'b@s.whatsapp.net' } });
    await send(base);
    await send({ ...base, attrs: { ...base.attrs, recipient: 'c@s.whatsapp.net' } });
    await send({ ...base, attrs: { ...base.attrs, type: 'read' } });
    await send({ ...base, attrs: { ...base.attrs } }, 404);
    assert.deepEqual(sent, [
        ['a@s.whatsapp.net', undefined, undefined, undefined],
        ['b@s.whatsapp.net', undefined, undefined, undefined],
        ['a@s.whatsapp.net', 'c@s.whatsapp.net', undefined, undefined],
        ['a@s.whatsapp.net', undefined, 'read', undefined],
        ['a@s.whatsapp.net', undefined, undefined, 404]
    ]);
});

test('ack menggabungkan pengiriman ganda yang sedang berjalan', async () => {
    let calls = 0;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const send = createAckSender({
        send: async () => {
            calls += 1;
            await gate;
        }
    });
    const node = { tag: 'receipt', attrs: { id: 'R2', from: 'chat@g.us', participant: 'a@s.whatsapp.net' } };
    const first = send(node);
    const second = send(node);
    release();
    await Promise.all([first, second]);
    await send(node);
    assert.equal(calls, 1);
});

test('ack yang gagal dapat dikirim ulang', async () => {
    let calls = 0;
    const send = createAckSender({
        send: async () => {
            calls += 1;
            if (calls === 1) {
                throw new Error('send failed');
            }
        }
    });
    const node = { tag: 'message', attrs: { id: 'M1', from: '123@s.whatsapp.net' } };
    await assert.rejects(() => send(node), /send failed/);
    await send(node);
    await send(node);
    assert.equal(calls, 2);
});

test('status tidak di-dedupe', async () => {
    let calls = 0;
    const send = createAckSender({ send: async () => { calls += 1; } });
    const node = { tag: 'status', attrs: { id: 'S1', from: 'status@broadcast' } };
    await send(node);
    await send(node);
    assert.equal(calls, 2);
});

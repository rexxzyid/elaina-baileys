import assert from 'node:assert/strict';
import test from 'node:test';
import { getErrorCodeFromStreamError } from '../src/internal/generics.js';
import { buildAckStanza } from '../src/protocol/stanza-ack.js';

test('stream error ack 500 is transient connectionClosed, not badSession', () => {
    const node = { tag: 'stream:error', attrs: { code: '500' }, content: [{ tag: 'ack', attrs: {} }] };
    assert.deepEqual(getErrorCodeFromStreamError(node), { reason: 'ack', statusCode: 428 });
});

test('other stream errors keep their status code', () => {
    const conflict = { tag: 'stream:error', attrs: {}, content: [{ tag: 'conflict', attrs: {} }] };
    assert.deepEqual(getErrorCodeFromStreamError(conflict), { reason: 'conflict', statusCode: 440 });
    const unknown = { tag: 'stream:error', attrs: { code: '500' }, content: [] };
    assert.deepEqual(getErrorCodeFromStreamError(unknown), { reason: 'unknown', statusCode: 500 });
});

test('ack stanza shape for message and notification', () => {
    const message = buildAckStanza({ tag: 'message', attrs: { id: 'ABC', from: '123@s.whatsapp.net', participant: '456@s.whatsapp.net', type: 'text' } }, undefined, '999@s.whatsapp.net');
    assert.equal(message.tag, 'ack');
    assert.equal(message.attrs.class, 'message');
    assert.equal(message.attrs.to, '123@s.whatsapp.net');
    assert.equal(message.attrs.from, '999@s.whatsapp.net');
    const nack = buildAckStanza({ tag: 'message', attrs: { id: 'ABC', from: '123@s.whatsapp.net' } }, 487, undefined);
    assert.equal(nack.attrs.error, '487');
    assert.equal('from' in nack.attrs, false);
});

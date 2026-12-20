import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { getErrorCodeFromStreamError } from '../src/internal/generics.js';
import { buildAckStanza } from '../src/protocol/stanza-ack.js';
import { attachStatusAckHandler } from '../src/Socket/status-ack.js';
import { emitFrameCallbacks } from '../src/Socket/frame-callbacks.js';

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

test('CB:status stanza is acknowledged', async () => {
    const ws = new EventEmitter();
    const acked = [];
    const logger = { debug() { }, error() { } };
    attachStatusAckHandler(ws, node => {
        acked.push(node);
    }, logger);
    const status = {
        tag: 'status',
        attrs: {
            from: '120363410154606795@newsletter',
            id: '3EB0695B21DA9E6D481DFB',
            server_id: '175',
            t: '1788496225',
            is_sender: 'true'
        }
    };
    ws.emit('CB:status', status);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(acked.length, 1);
    assert.equal(acked[0], status);
    const ack = buildAckStanza(status, undefined, '999@s.whatsapp.net');
    assert.deepEqual(ack.attrs, {
        id: '3EB0695B21DA9E6D481DFB',
        to: '120363410154606795@newsletter',
        class: 'status',
        from: '999@s.whatsapp.net'
    });
    const anonymousAck = buildAckStanza(status);
    assert.equal('from' in anonymousAck.attrs, false);
    ws.emit('CB:status', { tag: 'status', attrs: { from: '120363410154606795@newsletter' } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(acked.length, 1);
});

test('CB:status ack failure is logged without unhandled rejection', async () => {
    const ws = new EventEmitter();
    const errors = [];
    attachStatusAckHandler(ws, () => {
        throw new Error('send failed');
    }, { debug() { }, error(...args) { errors.push(args); } });
    ws.emit('CB:status', {
        tag: 'status',
        attrs: { from: '120363410154606795@newsletter', id: 'STATUS-ERR' }
    });
    await new Promise(resolve => setTimeout(resolve, 10));
    assert.equal(errors.length, 1);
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

test('frame status memicu callback CB:status tepat sekali', () => {
    const ws = new EventEmitter();
    const seen = [];
    ws.on('CB:status', node => seen.push(node));
    const frame = {
        tag: 'status',
        attrs: {
            from: 'status@broadcast',
            id: 'STATUS-FRAME',
            participant: '200000000002@lid'
        },
        content: []
    };
    emitFrameCallbacks(ws, frame);
    assert.equal(seen.length, 1);
    assert.equal(seen[0], frame);
});

test('frame biner tidak memicu callback status', () => {
    const ws = new EventEmitter();
    let fired = false;
    ws.on('CB:status', () => {
        fired = true;
    });
    assert.equal(emitFrameCallbacks(ws, new Uint8Array([1, 2, 3])), false);
    assert.equal(fired, false);
});

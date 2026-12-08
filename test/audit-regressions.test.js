/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { unlink } from 'node:fs/promises';
import { test } from 'node:test';
import { addTransactionCapability } from '../src/auth/utils.js';
import { fetchLatestBaileysVersion } from '../src/internal/generics.js';
import { encryptedStream } from '../src/media/wa-media.js';
import { LIDMappingStore } from '../src/Signal/lid-mapping.js';
import { WebSocketClient } from '../src/Socket/Client/websocket.js';

const logger = {
    level: 'silent',
    trace() { },
    debug() { },
    info() { },
    warn() { },
    error() { },
    fatal() { },
    child() { return this; }
};

const withDeadline = (promise, ms) => Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))
]);

test('fetchLatestBaileysVersion mem-parse versi dari seluruh isi file', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
        ok: true,
        status: 200,
        text: async () => [
            'import { proto } from "./proto.js";',
            'import { makeLibSignalRepository } from "./signal.js";',
            'import { Browsers } from "./browser.js";',
            'import logger from "./logger.js";',
            'const ignored = true;',
            'const version = [9, 8, 7];'
        ].join('\n')
    });
    try {
        const result = await fetchLatestBaileysVersion();
        assert.deepEqual(result.version, [9, 8, 7]);
        assert.equal(result.isLatest, true);
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});

test('fetchLatestBaileysVersion melaporkan kegagalan HTTP sebagai isLatest false', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
        ok: false,
        status: 404,
        statusText: 'Not Found'
    });
    try {
        const result = await fetchLatestBaileysVersion();
        assert.equal(result.isLatest, false);
        assert.ok(result.error);
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});

test('transaksi dengan key sama dengan tipe store tidak deadlock', async () => {
    const store = {
        async get(type, ids) {
            return Object.fromEntries(ids.map(id => [id, `${type}:${id}`]));
        },
        async set() { }
    };
    const keys = addTransactionCapability(store, logger, { maxCommitRetries: 1, delayBetweenTriesMs: 1 });
    const result = await withDeadline(
        keys.transaction(async () => await keys.get('lid-mapping', ['user1']), 'lid-mapping'),
        2000
    );
    assert.deepEqual(result, { user1: 'lid-mapping:user1' });
});

test('storeLIDPNMappings menyimpan pasangan pada urutan normal', async () => {
    const written = {};
    const keys = {
        async get() { return {}; },
        async set(data) { Object.assign(written, data['lid-mapping'] || {}); },
        async transaction(work) { return work(); }
    };
    const store = new LIDMappingStore(keys, logger);
    await store.storeLIDPNMappings([{ lid: '111222333444@lid', pn: '628123456789@s.whatsapp.net' }]);
    assert.equal(written['628123456789'], '111222333444');
    assert.equal(written['111222333444_reverse'], '628123456789');
});

test('storeLIDPNMappings menormalkan pasangan yang urutannya terbalik', async () => {
    const written = {};
    const keys = {
        async get() { return {}; },
        async set(data) { Object.assign(written, data['lid-mapping'] || {}); },
        async transaction(work) { return work(); }
    };
    const store = new LIDMappingStore(keys, logger);
    await store.storeLIDPNMappings([{ lid: '628123456789@s.whatsapp.net', pn: '111222333444@lid' }]);
    assert.equal(written['628123456789'], '111222333444');
    assert.equal(written['111222333444_reverse'], '628123456789');
});

test('encryptedStream menerima file remote yang masih di bawah maxContentLength', async () => {
    const payload = Buffer.alloc(10000, 0x41);
    const server = createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(payload.length) });
        res.end(payload);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
        const result = await encryptedStream(
            { url: `http://127.0.0.1:${port}/test.bin` },
            'document',
            { logger, opts: { maxContentLength: 12000 } }
        );
        assert.equal(result.fileLength, payload.length);
        await unlink(result.encFilePath).catch(() => { });
    }
    finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('encryptedStream menolak file remote yang melewati maxContentLength', async () => {
    const payload = Buffer.alloc(20000, 0x42);
    const server = createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': String(payload.length) });
        res.end(payload);
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
        await assert.rejects(
            encryptedStream(
                { url: `http://127.0.0.1:${port}/test.bin` },
                'document',
                { logger, opts: { maxContentLength: 12000 } }
            ),
            /content length exceeded/
        );
    }
    finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('WebSocketClient.close selesai saat socket sudah CLOSED', async () => {
    const client = new WebSocketClient(new URL('wss://example.invalid'), {});
    client.socket = {
        readyState: 3,
        once() { },
        close() { throw new Error('close must not be called'); }
    };
    await client.close();
    assert.equal(client.socket, null);
});

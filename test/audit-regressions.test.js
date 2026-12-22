/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import assert from 'node:assert/strict';
import { createCipheriv, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { unlink } from 'node:fs/promises';
import { test } from 'node:test';
import { addTransactionCapability } from '../src/auth/utils.js';
import { fetchLatestBaileysVersion } from '../src/internal/generics.js';
import { downloadContentFromMessage, encryptedStream, getMediaKeys, toBuffer } from '../src/media/wa-media.js';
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

test('transaksi nested antar-store tidak mencampur mutasi', async () => {
    const writtenA = [];
    const writtenB = [];
    const makeStore = written => ({
        async get() { return {}; },
        async set(data) { written.push(structuredClone(data)); }
    });
    const keysA = addTransactionCapability(makeStore(writtenA), logger, { maxCommitRetries: 1, delayBetweenTriesMs: 1 });
    const keysB = addTransactionCapability(makeStore(writtenB), logger, { maxCommitRetries: 1, delayBetweenTriesMs: 1 });
    await keysA.transaction(async () => {
        await keysA.set({ session: { a: 1 } });
        await keysB.transaction(async () => {
            await keysB.set({ session: { b: 2 } });
            assert.equal(keysA.isInTransaction(), true);
            assert.equal(keysB.isInTransaction(), true);
        }, 'b');
        await keysA.set({ session: { a2: 3 } });
    }, 'a');
    assert.deepEqual(writtenB, [{ session: { b: 2 } }]);
    assert.deepEqual(writtenA, [{ session: { a: 1, a2: 3 } }]);
});

test('set detached sesudah transaksi tutup lewat jalur non-transaksi', async () => {
    const written = [];
    const store = {
        async get() { return {}; },
        async set(data) { written.push(data); }
    };
    const keys = addTransactionCapability(store, logger, { maxCommitRetries: 1, delayBetweenTriesMs: 1 });
    let detached;
    await keys.transaction(async () => {
        detached = (async () => {
            await new Promise(resolve => setTimeout(resolve, 20));
            await keys.set({ session: { late: 1 } });
        })();
    }, 'late');
    await detached;
    assert.deepEqual(written, [{ session: { late: 1 } }]);
});

test('download media menolak host tidak tepercaya dan directPath crafted', async () => {
    const mediaKey = Buffer.alloc(32, 1);
    await assert.rejects(
        downloadContentFromMessage({ mediaKey, url: 'https://127.0.0.1/internal' }, 'image'),
        /Untrusted media URL/
    );
    await assert.rejects(
        downloadContentFromMessage({ mediaKey, directPath: '@127.0.0.1/internal', url: 'https://mmg.whatsapp.net/x' }, 'image'),
        /Invalid media directPath/
    );
    await assert.rejects(
        downloadContentFromMessage({ mediaKey, directPath: '//127.0.0.1/internal' }, 'image'),
        /Invalid media directPath/
    );
});

test('download media memverifikasi MAC', async () => {
    const mediaKey = Buffer.alloc(32, 2);
    const keys = await getMediaKeys(mediaKey, 'image');
    const plain = Buffer.from('hello media mac');
    const cipher = createCipheriv('aes-256-cbc', keys.cipherKey, keys.iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = createHmac('sha256', keys.macKey).update(keys.iv).update(encrypted).digest().subarray(0, 10);
    const payload = Buffer.concat([encrypted, mac]);
    const originalFetch = globalThis.fetch;
    try {
        globalThis.fetch = async () => new Response(payload);
        const stream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image');
        assert.deepEqual(await toBuffer(stream), plain);
        const tampered = Buffer.from(payload);
        tampered[0] ^= 1;
        globalThis.fetch = async () => new Response(tampered);
        const badStream = await downloadContentFromMessage({ mediaKey, directPath: '/v/test' }, 'image');
        await assert.rejects(toBuffer(badStream), /Media MAC mismatch/);
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});

test('download media tidak memancarkan plaintext sebelum MAC terverifikasi', async () => {
    const mediaKey = Buffer.alloc(32, 4);
    const keys = await getMediaKeys(mediaKey, 'image');
    const plain = Buffer.from('plaintext panjang untuk diuji '.repeat(8));
    const cipher = createCipheriv('aes-256-cbc', keys.cipherKey, keys.iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = createHmac('sha256', keys.macKey).update(keys.iv).update(encrypted).digest().subarray(0, 10);
    const tampered = Buffer.from(Buffer.concat([encrypted, mac]));
    tampered[0] ^= 1;
    const originalFetch = globalThis.fetch;
    try {
        globalThis.fetch = async () => new Response(tampered);
        const badStream = await downloadContentFromMessage({ mediaKey, directPath: '/v/stream-test' }, 'image');
        const chunks = [];
        let failure;
        try {
            for await (const chunk of badStream) {
                chunks.push(chunk);
            }
        }
        catch (error) {
            failure = error;
        }
        assert.match(failure?.message ?? '', /Media MAC mismatch/);
        assert.equal(chunks.length, 0);
        globalThis.fetch = async () => new Response(Buffer.concat([encrypted, mac]));
        const goodStream = await downloadContentFromMessage({ mediaKey, directPath: '/v/stream-test' }, 'image');
        assert.deepEqual(await toBuffer(goodStream), plain);
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});

test('download media mengabaikan Range dari caller agar MAC tetap diverifikasi', async () => {    const mediaKey = Buffer.alloc(32, 3);
    const keys = await getMediaKeys(mediaKey, 'image');
    const plain = Buffer.from('hello media mac range');
    const cipher = createCipheriv('aes-256-cbc', keys.cipherKey, keys.iv);
    const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = createHmac('sha256', keys.macKey).update(keys.iv).update(encrypted).digest().subarray(0, 10);
    const payload = Buffer.concat([encrypted, mac]);
    const originalFetch = globalThis.fetch;
    let sentHeaders;
    try {
        globalThis.fetch = async (_url, init) => {
            sentHeaders = new Headers(init.headers);
            return new Response(payload);
        };
        const stream = await downloadContentFromMessage(
            { mediaKey, directPath: '/v/range-test' },
            'image',
            { options: { headers: { Range: 'bytes=0-9', 'X-Test': 'ok' } } }
        );
        assert.equal(sentHeaders.get('range'), null);
        assert.equal(sentHeaders.get('x-test'), 'ok');
        assert.deepEqual(await toBuffer(stream), plain);
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});

test('WebSocket non-101 menghasilkan close bukan menggantung', async () => {
    const server = createServer((req, res) => {
        res.writeHead(403);
        res.end();
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
        const client = new WebSocketClient(new URL(`ws://127.0.0.1:${port}`), { connectTimeoutMs: 2000, options: {} });
        const closed = new Promise(resolve => client.once('close', resolve));
        client.on('error', () => { });
        client.connect();
        await withDeadline(closed, 3000);
    }
    finally {
        await new Promise(resolve => server.close(resolve));
    }
});

test('range media menolak respons 200 tanpa content-range', async () => {
    const mediaKey = Buffer.alloc(32, 3);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(Buffer.alloc(64));
    try {
        await assert.rejects(
            downloadContentFromMessage({ mediaKey, directPath: '/v/range' }, 'image', { startByte: 32 }),
            /Media range response is invalid/
        );
    }
    finally {
        globalThis.fetch = originalFetch;
    }
});

test('biz list mengikuti tipe list dan lookup flow aman dari prototipe', async () => {
    const { getBizBinaryNode } = await import('../src/WABinary/generic-utils.js');
    const single = getBizBinaryNode({ listMessage: { listType: 1 } });
    const product = getBizBinaryNode({ listMessage: { listType: 2 } });
    const flow = getBizBinaryNode({ interactiveMessage: { nativeFlowMessage: { buttons: [{ name: 'constructor' }] } } });
    assert.equal(single.content[0].attrs.type, 'single_select');
    assert.equal(product.content[0].attrs.type, 'product_list');
    assert.equal(flow.content[0].content[0].attrs.name, 'mixed');
});

test('lookup browser aman dari properti prototipe', async () => {
    const { sanitizeBrowser } = await import('../src/Socket/browser.js');
    const { getCompanionWebClientType, CompanionWebClientType } = await import('../src/auth/companion-reg.js');
    assert.equal(sanitizeBrowser(['constructor', 'Chrome', undefined])[0], 'Ubuntu');
    assert.equal(getCompanionWebClientType(['Ubuntu', 'constructor']), CompanionWebClientType.OTHER_WEB_CLIENT);
});

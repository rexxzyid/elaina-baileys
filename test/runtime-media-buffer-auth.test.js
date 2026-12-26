/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { makeEventBuffer } from '../src/Socket/event-buffer.js';
import { getBinaryNodeChildren } from '../src/WABinary/generic-utils.js';
import { makeLibSignalRepository } from '../src/Signal/libsignal.js';
import { initAuthCreds, addTransactionCapability } from '../src/auth/utils.js';
import { useRedisAuthState } from '../src/auth/providers/redis.js';

const execFileAsync = promisify(execFile);
const silentLogger = {
    level: 'silent',
    trace() {},
    debug() {},
    info() {},
    warn() {},
    error() {},
    child() {
        return this;
    }
};

test('event-buffer merges multiple buffered groups.update events for the same group', () => {
    const ev = makeEventBuffer(silentLogger);
    const received = [];
    ev.on('groups.update', updates => received.push(updates));

    ev.buffer();
    ev.emit('groups.update', [{ id: '123@g.us', subject: 'Nama Baru' }]);
    ev.emit('groups.update', [{ id: '123@g.us', desc: 'Deskripsi Baru', announce: true }]);
    ev.emit('groups.update', [{ id: '456@g.us', subject: 'Grup Lain' }]);
    ev.flush();

    assert.equal(received.length, 1);
    assert.deepEqual(received[0], [
        { id: '123@g.us', subject: 'Nama Baru', desc: 'Deskripsi Baru', announce: true },
        { id: '456@g.us', subject: 'Grup Lain' }
    ]);
    ev.destroy();
});

test('getBinaryNodeChildren isolates cached arrays and refreshes when node.content changes', () => {
    const node = {
        tag: 'pair-device',
        attrs: {},
        content: [
            { tag: 'ref', attrs: {}, content: 'ref-1' },
            null,
            { tag: 'ref', attrs: {}, content: 'ref-2' }
        ]
    };

    const first = getBinaryNodeChildren(node, 'ref');
    assert.deepEqual(first.map(n => n.content), ['ref-1', 'ref-2']);
    first.shift();

    const second = getBinaryNodeChildren(node, 'ref');
    assert.deepEqual(second.map(n => n.content), ['ref-1', 'ref-2']);

    node.content.push({ tag: 'ref', attrs: {}, content: 'ref-3' });
    const third = getBinaryNodeChildren(node, 'ref');
    assert.deepEqual(third.map(n => n.content), ['ref-1', 'ref-2', 'ref-3']);
});

test('libsignal deleteSession resolves PN JIDs to their LID wire session address', async () => {
    const store = new Map();
    const rawKeys = {
        async get(type, ids) {
            const out = {};
            for (const id of ids) {
                const key = `${type}:${id}`;
                if (store.has(key)) {
                    out[id] = store.get(key);
                }
            }
            return out;
        },
        async set(data) {
            for (const [type, entries] of Object.entries(data)) {
                for (const [id, value] of Object.entries(entries)) {
                    const key = `${type}:${id}`;
                    if (value === null || value === undefined) {
                        store.delete(key);
                    }
                    else {
                        store.set(key, value);
                    }
                }
            }
        }
    };

    const keys = addTransactionCapability(rawKeys, silentLogger, { maxCommitRetries: 1, delayBetweenTriesMs: 1 });
    const creds = initAuthCreds();
    const repo = makeLibSignalRepository({ creds, keys }, silentLogger, async () => []);

    await repo.lidMapping.storeLIDPNMappings([{ lid: '999888@lid', pn: '628111@s.whatsapp.net' }]);
    await keys.set({
        session: {
            '999888_1.0': { dummy: 'lid-session' },
            '628111.0': { dummy: 'pn-session' },
            '777666_1.0': { dummy: 'other-session' }
        }
    });

    await repo.deleteSession(['628111@s.whatsapp.net']);

    assert.equal(store.has('session:999888_1.0'), false);
    assert.equal(store.has('session:628111.0'), false);
    assert.equal(store.has('session:777666_1.0'), true);

    await repo.deleteSession(['777666@lid']);
    assert.equal(store.has('session:777666_1.0'), false);
    repo.close();
});

test('useRedisAuthState uses non-blocking SCAN or scanIterator when available', async () => {
    const makeBaseHashes = () => {
        const hashes = new Map();
        const ensure = k => hashes.get(k) ?? hashes.set(k, new Map()).get(k);
        return { hashes, ensure };
    };

    {
        const { hashes, ensure } = makeBaseHashes();
        ensure('baileys_auth:other:creds').set('creds', '{}');
        const calls = [];
        const client = {
            hget: async (k, f) => hashes.get(k)?.get(f) ?? null,
            hmget: async (k, fs) => fs.map(f => hashes.get(k)?.get(f) ?? null),
            hset: async (k, f, v) => { ensure(k).set(f, v); },
            hdel: async (k, f) => { hashes.get(k)?.delete(f); },
            del: async ks => {
                calls.push(['del', ks]);
                for (const k of [].concat(ks)) hashes.delete(k);
            },
            scan: async (cursor, _m, pattern) => {
                calls.push(['scan', cursor, pattern]);
                const head = pattern.slice(0, -1);
                const matching = [...hashes.keys()].filter(k => k.startsWith(head));
                if (cursor === '0') {
                    return ['42', matching.slice(0, 1)];
                }
                return ['0', matching.slice(1)];
            },
            keys: async () => {
                throw new Error('blocking KEYS must not be called when SCAN exists');
            }
        };

        const auth = await useRedisAuthState({ client });
        await auth.saveCreds();
        await auth.state.keys.set({ 'pre-key': { 1: { public: Buffer.from([1]), private: Buffer.from([2]) } } });
        await auth.clearAuth();

        assert.equal(calls.filter(c => c[0] === 'scan').length, 2);
        assert.equal(hashes.has('baileys_auth:default:creds'), false);
        assert.equal(hashes.has('baileys_auth:default:pre-key'), false);
        assert.equal(hashes.has('baileys_auth:other:creds'), true);
    }

    {
        const { hashes, ensure } = makeBaseHashes();
        const calls = [];
        const client = {
            hGet: async (k, f) => hashes.get(k)?.get(f) ?? null,
            hmGet: async (k, fs) => fs.map(f => hashes.get(k)?.get(f) ?? null),
            hSet: async (k, f, v) => { ensure(k).set(f, v); },
            hDel: async (k, f) => { hashes.get(k)?.delete(f); },
            del: async ks => {
                calls.push(['del', ks]);
                for (const k of [].concat(ks)) hashes.delete(k);
            },
            scan: async (cursor, opts) => {
                calls.push(['scan', cursor, opts]);
                const head = opts.MATCH.slice(0, -1);
                return { cursor: 0, keys: [...hashes.keys()].filter(k => k.startsWith(head)) };
            }
        };

        const auth = await useRedisAuthState({ client });
        await auth.saveCreds();
        await auth.clearAuth();

        assert.equal(calls[0][0], 'scan');
        assert.equal(hashes.size, 0);
    }

    {
        const { hashes, ensure } = makeBaseHashes();
        let iteratorCalled = false;
        const client = {
            hGet: async (k, f) => hashes.get(k)?.get(f) ?? null,
            hmGet: async (k, fs) => fs.map(f => hashes.get(k)?.get(f) ?? null),
            hSet: async (k, f, v) => { ensure(k).set(f, v); },
            hDel: async (k, f) => { hashes.get(k)?.delete(f); },
            del: async ks => { for (const k of [].concat(ks)) hashes.delete(k); },
            async *scanIterator(opts) {
                iteratorCalled = true;
                const head = opts.MATCH.slice(0, -1);
                const matching = [...hashes.keys()].filter(k => k.startsWith(head));
                yield matching;
            },
            keys: async () => {
                throw new Error('blocking KEYS must not be called when scanIterator exists');
            }
        };

        const auth = await useRedisAuthState({ client });
        await auth.saveCreds();
        await auth.clearAuth();

        assert.equal(iteratorCalled, true);
        assert.equal(hashes.size, 0);
    }
});

test('runFfmpeg kills the FfmpegCommand instance when output exceeds maxOutputBytes', async () => {
    const ffmpegModUrl = pathToFileURL(resolve('src/media/transcode/ffmpeg.js')).href;
    const loaderSource = `
export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'fluent-ffmpeg') {
        return { url: 'stub:fluent-ffmpeg', shortCircuit: true };
    }
    return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
    if (url === 'stub:fluent-ffmpeg') {
        return {
            format: 'module',
            shortCircuit: true,
            source: \`
                globalThis.__ffmpegKills = [];
                export default function fakeFfmpeg() {
                    const cmd = {
                        outputOptions() { return cmd; },
                        on() { return cmd; },
                        kill(signal) { globalThis.__ffmpegKills.push(signal); },
                        pipe(dest) {
                            queueMicrotask(() => {
                                dest.write(Buffer.alloc(64, 1));
                                dest.end();
                            });
                            return dest;
                        }
                    };
                    return cmd;
                }
            \`
        };
    }
    return nextLoad(url, context);
}
`;
    const hookUrl = `data:text/javascript;base64,${Buffer.from(`import { register } from 'node:module'; register(${JSON.stringify(`data:text/javascript;base64,${Buffer.from(loaderSource).toString('base64')}`)});`).toString('base64')}`;
    const script = `
        import assert from 'node:assert/strict';
        import { runFfmpeg } from ${JSON.stringify(ffmpegModUrl)};
        await assert.rejects(
            () => runFfmpeg(Buffer.from('in'), {}, ['-f', 'ogg'], 'transcode failed', 16),
            err => err?.output?.statusCode === 413
        );
        assert.deepEqual(globalThis.__ffmpegKills, ['SIGKILL']);
    `;
    await execFileAsync(process.execPath, ['--import', hookUrl, '--input-type=module', '-e', script]);
});

test('getUrlInfo returns metadata without crashing when uploadImage is set and images are empty', async () => {
    const linkPreviewModUrl = pathToFileURL(resolve('src/messages/link-preview.js')).href;
    const loaderSource = `
export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'link-preview-js') {
        return { url: 'stub:link-preview-js', shortCircuit: true };
    }
    return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
    if (url === 'stub:link-preview-js') {
        return {
            format: 'module',
            shortCircuit: true,
            source: \`
                export async function getLinkPreview(target) {
                    if (target.includes('undef')) {
                        return { url: target, title: 'Undefined Images', description: 'desc' };
                    }
                    return { url: target, title: 'Empty Images', description: 'desc', images: [] };
                }
            \`
        };
    }
    return nextLoad(url, context);
}
`;
    const hookUrl = `data:text/javascript;base64,${Buffer.from(`import { register } from 'node:module'; register(${JSON.stringify(`data:text/javascript;base64,${Buffer.from(loaderSource).toString('base64')}`)});`).toString('base64')}`;
    const script = `
        import assert from 'node:assert/strict';
        import { getUrlInfo } from ${JSON.stringify(linkPreviewModUrl)};
        const uploadImage = async () => { throw new Error('uploadImage must not be called without image'); };
        const emptyRes = await getUrlInfo('https://example.com/empty', { uploadImage });
        assert.equal(emptyRes.title, 'Empty Images');
        assert.equal(emptyRes.originalThumbnailUrl, undefined);
        assert.equal(emptyRes.highQualityThumbnail, undefined);
        const undefRes = await getUrlInfo('https://example.com/undef', { uploadImage });
        assert.equal(undefRes.title, 'Undefined Images');
        assert.equal(undefRes.originalThumbnailUrl, undefined);
    `;
    await execFileAsync(process.execPath, ['--import', hookUrl, '--input-type=module', '-e', script]);
});

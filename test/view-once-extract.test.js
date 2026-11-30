import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExtracViewOnceMessageTYPE } from '../src/Utils/extract-view-once.js';

const incoming = (id, content, wrapper = 'viewOnceMessageV2') => ({
    key: { id, remoteJid: 'chat@s.whatsapp.net', fromMe: false },
    message: { [wrapper]: { message: content } },
    sender: 'sender@s.whatsapp.net'
});

const quoted = (id, content) => ({
    key: { id, remoteJid: 'chat@s.whatsapp.net' },
    isViewOnce: true,
    msg: content,
    sender: 'sender@s.whatsapp.net'
});

const downloader = calls => async (node, mediaType) => {
    calls.push({ node, mediaType });
    return (async function* () {
        yield Buffer.from('decrypted:');
        yield Buffer.from(`${node.directPath}:${mediaType}`);
    })();
};

test('ExtracViewOnceMessageTYPE caches wrapped text by chat and message ID', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const source = incoming('TEXT', { extendedTextMessage: { text: 'teks rahasia' } });
    source.message = { ephemeralMessage: { message: source.message } };
    const cached = await rvo.cacheIncoming(source);
    assert.equal(cached.mediaType, 'text');
    assert.equal(cached.text, 'teks rahasia');
    const result = await rvo.extract(quoted('TEXT', {}));
    assert.equal(result.text, 'teks rahasia');
    assert.equal(result.chat, 'chat@s.whatsapp.net');
    assert.equal(result.sender, 'sender@s.whatsapp.net');
});

test('ExtracViewOnceMessageTYPE downloads image once and uses cached buffer for incomplete previews', async () => {
    const calls = [];
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader(calls) });
    await rvo.cacheIncoming(incoming('IMAGE', {
        imageMessage: { directPath: '/image', mimetype: 'image/jpeg', caption: 'caption', viewOnce: true }
    }));
    const preview = quoted('IMAGE', { imageMessage: { viewOnce: true, caption: 'caption' } });
    const first = await rvo.extract(preview);
    const second = await rvo.extract(preview);
    assert.equal(first.buffer.toString(), 'decrypted:/image:image');
    assert.equal(second.buffer.toString(), first.buffer.toString());
    assert.equal(first.mimetype, 'image/jpeg');
    assert.equal(first.caption, 'caption');
    assert.equal(calls.length, 1);
});

test('ExtracViewOnceMessageTYPE extracts video and audio directly when cache is empty', async () => {
    const calls = [];
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader(calls) });
    const video = await rvo.extract(incoming('VIDEO', {
        videoMessage: { directPath: '/video', mimetype: 'video/mp4' }
    }, 'viewOnceMessage'));
    const audio = await rvo.extract(quoted('AUDIO', {
        audioMessage: { directPath: '/audio', mimetype: 'audio/ogg; codecs=opus', viewOnce: true }
    }));
    assert.equal(video.mediaType, 'video');
    assert.equal(video.buffer.toString(), 'decrypted:/video:video');
    assert.equal(audio.mediaType, 'audio');
    assert.equal(audio.buffer.toString(), 'decrypted:/audio:audio');
    assert.equal(calls.length, 2);
});

test('ExtracViewOnceMessageTYPE expires entries and isolates instances', async () => {
    const first = new ExtracViewOnceMessageTYPE({ ttl: 0, download: downloader([]) });
    const second = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const source = incoming('EXPIRED', { conversation: 'sementara' }, 'viewOnceMessageV2Extension');
    await first.cacheIncoming(source);
    assert.equal(first.get(source), null);
    await second.cacheIncoming(source);
    assert.equal(first.get(source), null);
    assert.equal(second.get(source).text, 'sementara');
    second.clear();
    assert.equal(second.get(source), null);
});

test('ExtracViewOnceMessageTYPE ignores ordinary and outgoing messages', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const ordinary = { key: { id: 'NORMAL', remoteJid: 'chat@s.whatsapp.net' }, message: { conversation: 'biasa' } };
    const outgoing = incoming('OUTGOING', { conversation: 'milik sendiri' });
    outgoing.key.fromMe = true;
    assert.equal(await rvo.cacheIncoming(ordinary), null);
    assert.equal(await rvo.cacheIncoming(outgoing), null);
    await assert.rejects(rvo.extract(ordinary), /not view-once/);
});

test('ExtracViewOnceMessageTYPE rejects unavailable placeholders instead of inventing media', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const placeholder = { key: { id: 'EMPTY', remoteJid: 'chat@s.whatsapp.net', isViewOnce: true } };
    await assert.rejects(rvo.cacheIncoming(placeholder), /unavailable or unsupported/);
    await assert.rejects(rvo.extract(placeholder), /unavailable or unsupported/);
});

test('ExtracViewOnceMessageTYPE is exported from the package root', async () => {
    const root = await import('../src/index.js');
    assert.equal(root.ExtracViewOnceMessageTYPE, ExtracViewOnceMessageTYPE);
});

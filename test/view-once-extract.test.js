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

test('ExtracViewOnceMessageTYPE captures raw snapshots without downloading until extraction', async () => {
    const calls = [];
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader(calls) });
    const record = rvo.capture(incoming('SNAPSHOT', {
        imageMessage: {
            mediaKey: Buffer.alloc(32, 1),
            directPath: '/snapshot',
            mimetype: 'image/jpeg',
            viewOnce: true
        }
    }));
    assert.equal(record.parsed.hasKeys, true);
    assert.equal(calls.length, 0);
    const result = await rvo.extract(quoted('SNAPSHOT', { imageMessage: { viewOnce: true } }));
    assert.equal(result.buffer.toString(), 'decrypted:/snapshot:image');
    assert.equal(result.source, 'id');
    assert.equal(calls.length, 1);
});

test('ExtracViewOnceMessageTYPE matches original media by fileSha256', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const fileSha256 = Buffer.alloc(32, 7);
    rvo.capture(incoming('HASH_SOURCE', {
        imageMessage: {
            mediaKey: Buffer.alloc(32, 2),
            fileSha256,
            directPath: '/hash-source',
            viewOnce: true
        }
    }));
    const result = await rvo.extract(quoted('DIFFERENT_ID', {
        imageMessage: { fileSha256, viewOnce: true }
    }));
    assert.equal(result.source, 'fileSha256');
    assert.equal(result.buffer.toString(), 'decrypted:/hash-source:image');
});

test('ExtracViewOnceMessageTYPE matches original media by thumbnail hash', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const jpegThumbnail = Buffer.from('same-thumbnail');
    rvo.capture(incoming('THUMB_SOURCE', {
        imageMessage: {
            mediaKey: Buffer.alloc(32, 3),
            directPath: '/thumb-source',
            jpegThumbnail,
            viewOnce: true
        }
    }));
    const result = await rvo.extract(quoted('THUMB_QUOTE', {
        imageMessage: { jpegThumbnail, viewOnce: true }
    }));
    assert.equal(result.source, 'thumbnailHash');
    assert.equal(result.buffer.toString(), 'decrypted:/thumb-source:image');
});

test('ExtracViewOnceMessageTYPE scans external stores across JID variants', async () => {
    const searched = [];
    const stored = incoming('EXTERNAL', {
        imageMessage: { mediaKey: Buffer.alloc(32, 4), directPath: '/external', viewOnce: true }
    });
    const rvo = new ExtracViewOnceMessageTYPE({
        download: downloader([]),
        stores: [{
            async loadMessage(id, jid) {
                searched.push(`${id}:${jid}`);
                return jid === '123@lid' ? stored : null;
            }
        }]
    });
    const result = await rvo.extract({
        key: { id: 'EXTERNAL', remoteJid: '123:4@s.whatsapp.net' },
        isViewOnce: true,
        msg: { imageMessage: { viewOnce: true } }
    });
    assert.equal(result.buffer.toString(), 'decrypted:/external:image');
    assert.ok(searched.some(value => value.endsWith(':123@lid')));
});

test('ExtracViewOnceMessageTYPE binds upsert and update without replacing keyed snapshots', async () => {
    const { EventEmitter } = await import('node:events');
    const ev = new EventEmitter();
    const client = { ev };
    const calls = [];
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader(calls) });
    rvo.bind(client);
    const source = incoming('UPDATE', {
        imageMessage: { mediaKey: Buffer.alloc(32, 5), directPath: '/update', viewOnce: true }
    });
    ev.emit('messages.upsert', { messages: [source] });
    ev.emit('messages.update', [{
        key: source.key,
        update: { message: { imageMessage: { viewOnce: true } } }
    }]);
    const result = await rvo.extract(quoted('UPDATE', { imageMessage: { viewOnce: true } }));
    assert.equal(result.buffer.toString(), 'decrypted:/update:image');
    assert.equal(calls.length, 1);
    rvo.unbind(client);
    assert.equal(ev.listenerCount('messages.upsert'), 0);
    assert.equal(ev.listenerCount('messages.update'), 0);
});

test('ExtracViewOnceMessageTYPE falls back to downloadMediaMessage', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({
        download: async () => { throw new Error('direct failed'); },
        mediaDownload: async message => Buffer.from(`fallback:${message.key.id}`)
    });
    const result = await rvo.extract(incoming('FALLBACK', {
        imageMessage: { mediaKey: Buffer.alloc(32, 6), directPath: '/fallback', viewOnce: true }
    }));
    assert.equal(result.buffer.toString(), 'fallback:FALLBACK');
});

test('ExtracViewOnceMessageTYPE refreshes media through updateMediaMessage', async () => {
    let refreshed = 0;
    const client = {
        async updateMediaMessage(message) {
            refreshed += 1;
            message.message.imageMessage.directPath = '/fresh';
            return message;
        }
    };
    const rvo = new ExtracViewOnceMessageTYPE({
        client,
        download: async node => {
            if (node.directPath !== '/fresh') throw new Error('stale path');
            return (async function* () { yield Buffer.from('fresh-media'); })();
        },
        mediaDownload: async () => { throw new Error('fallback failed'); }
    });
    const result = await rvo.extract(incoming('REUPLOAD', {
        imageMessage: { mediaKey: Buffer.alloc(32, 8), directPath: '/stale', viewOnce: true }
    }));
    assert.equal(result.buffer.toString(), 'fresh-media');
    assert.equal(refreshed, 1);
});

test('ExtracViewOnceMessageTYPE supports PTV sticker document and generic content', async () => {
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader([]) });
    const ptv = await rvo.extract(incoming('PTV', {
        ptvMessage: { mediaKey: Buffer.alloc(32, 9), directPath: '/ptv', viewOnce: true }
    }));
    const sticker = await rvo.extract(incoming('STICKER', {
        stickerMessage: { mediaKey: Buffer.alloc(32, 10), directPath: '/sticker', viewOnce: true }
    }));
    const document = await rvo.extract(incoming('DOCUMENT', {
        documentMessage: { mediaKey: Buffer.alloc(32, 11), directPath: '/document', fileName: 'secret.pdf', viewOnce: true }
    }));
    const location = await rvo.extract(incoming('LOCATION', {
        locationMessage: { degreesLatitude: 1, degreesLongitude: 2, viewOnce: true }
    }));
    assert.equal(ptv.mediaType, 'video');
    assert.equal(ptv.ptv, true);
    assert.equal(sticker.mediaType, 'sticker');
    assert.equal(document.mediaType, 'document');
    assert.equal(document.fileName, 'secret.pdf');
    assert.equal(location.mediaType, 'message');
    assert.equal(location.content.locationMessage.viewOnce, undefined);
});

test('ExtracViewOnceMessageTYPE returns an explicit thumbnail fallback', async () => {
    const jpegThumbnail = Buffer.from('preview-only');
    const rvo = new ExtracViewOnceMessageTYPE({
        download: async () => { throw new Error('no media'); },
        mediaDownload: async () => { throw new Error('no media'); }
    });
    const result = await rvo.extract(quoted('PREVIEW', {
        imageMessage: { jpegThumbnail, viewOnce: true }
    }));
    assert.equal(result.mediaType, 'image');
    assert.equal(result.thumbnail, true);
    assert.equal(result.buffer, jpegThumbnail);
});

test('ExtracViewOnceMessageTYPE never guesses an unrelated recent media by type', async () => {
    const calls = [];
    const rvo = new ExtracViewOnceMessageTYPE({ download: downloader(calls) });
    rvo.capture(incoming('RECENT_SOURCE', {
        imageMessage: {
            mediaKey: Buffer.alloc(32, 12),
            fileSha256: Buffer.alloc(32, 12),
            jpegThumbnail: Buffer.from('original-thumb'),
            directPath: '/must-not-leak',
            viewOnce: true
        }
    }));
    const preview = Buffer.from('different-thumb');
    const result = await rvo.extract(quoted('UNRELATED', {
        imageMessage: {
            fileSha256: Buffer.alloc(32, 13),
            jpegThumbnail: preview,
            viewOnce: true
        }
    }));
    assert.equal(result.thumbnail, true);
    assert.equal(result.buffer, preview);
    assert.equal(calls.length, 0);
});

test('ExtracViewOnceMessageTYPE is exported from the package root', async () => {
    const root = await import('../src/index.js');
    assert.equal(root.ExtracViewOnceMessageTYPE, ExtracViewOnceMessageTYPE);
});

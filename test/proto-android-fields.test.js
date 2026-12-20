import test from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';

test('BotMetadata searchMetadata menjadi alias wire dari sessionMetadata', () => {
    const message = proto.BotMetadata.fromObject({
        searchMetadata: { sessionId: 'session-1', sessionSource: 1 }
    });
    assert.equal(message.sessionMetadata.sessionId, 'session-1');
    assert.equal(message.searchMetadata.sessionId, 'session-1');
    const encoded = proto.BotMetadata.encode(message).finish();
    const decoded = proto.BotMetadata.decode(encoded);
    assert.equal(decoded.searchMetadata.sessionId, 'session-1');
    assert.equal(decoded.sessionMetadata.sessionId, 'session-1');
    const object = proto.BotMetadata.toObject(decoded);
    assert.equal(object.searchMetadata.sessionId, 'session-1');
    assert.equal(object.sessionMetadata.sessionId, 'session-1');
    const legacy = proto.BotMetadata.fromObject({ sessionMetadata: { sessionId: 'legacy' } });
    assert.equal(legacy.searchMetadata.sessionId, 'legacy');
});

test('MessageContextInfo threadIds menjadi alias wire dari threadId', () => {
    const thread = { threadType: 1, threadKey: { remoteJid: '123@s.whatsapp.net', id: 'T1' } };
    const message = proto.MessageContextInfo.fromObject({ threadIds: [thread] });
    assert.equal(message.threadId.length, 1);
    assert.equal(message.threadIds.length, 1);
    const encoded = proto.MessageContextInfo.encode(message).finish();
    const decoded = proto.MessageContextInfo.decode(encoded);
    assert.equal(decoded.threadId.length, 1);
    assert.equal(decoded.threadIds.length, 1);
    assert.equal(decoded.threadIds[0].threadKey.id, 'T1');
    const object = proto.MessageContextInfo.toObject(decoded);
    assert.equal(object.threadIds.length, 1);
    assert.equal(object.threadId.length, 1);
    const legacy = proto.MessageContextInfo.fromObject({ threadId: [thread] });
    assert.equal(legacy.threadIds.length, 1);
});

test('EmbeddedMusic lastLicenseCheckTimestampMs berada di nomor 12 yang sama dengan musicSongStartTimeInMs', () => {
    const music = proto.EmbeddedMusic.fromObject({
        songId: 'song-1',
        lastLicenseCheckTimestampMs: 123456789
    });
    assert.equal(String(music.musicSongStartTimeInMs), '123456789');
    assert.equal(String(music.lastLicenseCheckTimestampMs), '123456789');
    const encoded = proto.EmbeddedMusic.encode(music).finish();
    assert.equal(encoded.some(byte => byte === 0x60), true);
    const decoded = proto.EmbeddedMusic.decode(encoded);
    assert.equal(String(decoded.lastLicenseCheckTimestampMs), '123456789');
    assert.equal(String(decoded.musicSongStartTimeInMs), '123456789');
    const object = proto.EmbeddedMusic.toObject(decoded, { longs: String });
    assert.equal(object.lastLicenseCheckTimestampMs, '123456789');
    assert.equal(object.musicSongStartTimeInMs, '123456789');
});

test('SenderKeyDistributionMessage mendukung chainkeys berulang di nomor 3', () => {
    const first = Buffer.from([1, 2, 3]);
    const second = Buffer.from([4, 5, 6]);
    const message = proto.SenderKeyDistributionMessage.fromObject({
        id: 1,
        iteration: 2,
        chainkeys: [first, second],
        signingKey: Buffer.from([7, 8])
    });
    assert.equal(message.chainkeys.length, 2);
    const encoded = proto.SenderKeyDistributionMessage.encode(message).finish();
    const decoded = proto.SenderKeyDistributionMessage.decode(encoded);
    assert.equal(decoded.chainkeys.length, 2);
    assert.deepEqual(Buffer.from(decoded.chainkeys[0]), first);
    assert.deepEqual(Buffer.from(decoded.chainkeys[1]), second);
    assert.deepEqual(Buffer.from(decoded.chainKey), second);
    const again = proto.SenderKeyDistributionMessage.decode(proto.SenderKeyDistributionMessage.encode(decoded).finish());
    assert.equal(again.chainkeys.length, 2);
    const single = proto.SenderKeyDistributionMessage.fromObject({ id: 9, chainKey: Buffer.from([9]) });
    assert.equal(single.chainKey.length, 1);
    const singleDecoded = proto.SenderKeyDistributionMessage.decode(proto.SenderKeyDistributionMessage.encode(single).finish());
    assert.deepEqual(Buffer.from(singleDecoded.chainKey), Buffer.from([9]));
    assert.equal(singleDecoded.chainkeys.length, 1);
});

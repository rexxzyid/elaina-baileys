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
    const plain = proto.BotMetadata.encode({ searchMetadata: { sessionId: 'plain' } }).finish();
    assert.ok(plain.length > 0);
    assert.equal(proto.BotMetadata.decode(plain).sessionMetadata.sessionId, 'plain');
    const precedence = proto.BotMetadata.fromObject({
        sessionMetadata: { sessionId: 'canonical' },
        searchMetadata: { sessionId: 'alias' }
    });
    assert.equal(precedence.sessionMetadata.sessionId, 'canonical');
    const plainObject = proto.BotMetadata.toObject({ searchMetadata: { sessionId: 'obj' } });
    assert.equal(plainObject.sessionMetadata.sessionId, 'obj');
    assert.equal(plainObject.searchMetadata.sessionId, 'obj');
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
    const plain = proto.MessageContextInfo.encode({ threadIds: [thread] }).finish();
    assert.ok(plain.length > 0);
    assert.equal(proto.MessageContextInfo.decode(plain).threadId.length, 1);
    const precedence = proto.MessageContextInfo.fromObject({ threadId: [thread], threadIds: [] });
    assert.equal(precedence.threadId.length, 1);
    const plainObject = proto.MessageContextInfo.toObject({ threadIds: [thread] });
    assert.equal(plainObject.threadId.length, 1);
    assert.equal(plainObject.threadIds.length, 1);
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
    const plain = proto.EmbeddedMusic.encode({ lastLicenseCheckTimestampMs: 123456789 }).finish();
    assert.ok(plain.length > 0);
    assert.equal(String(proto.EmbeddedMusic.decode(plain).musicSongStartTimeInMs), '123456789');
    const precedence = proto.EmbeddedMusic.fromObject({
        musicSongStartTimeInMs: 111,
        lastLicenseCheckTimestampMs: 222
    });
    assert.equal(String(precedence.musicSongStartTimeInMs), '111');
    const plainObject = proto.EmbeddedMusic.toObject({ lastLicenseCheckTimestampMs: 333 }, { longs: String });
    assert.equal(plainObject.musicSongStartTimeInMs, '333');
    assert.equal(plainObject.lastLicenseCheckTimestampMs, '333');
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
    assert.deepEqual(Buffer.from(message.chainKey), second);
    const encoded = proto.SenderKeyDistributionMessage.encode(message).finish();
    const decoded = proto.SenderKeyDistributionMessage.decode(encoded);
    assert.equal(decoded.chainkeys.length, 2);
    assert.deepEqual(Buffer.from(decoded.chainkeys[0]), first);
    assert.deepEqual(Buffer.from(decoded.chainkeys[1]), second);
    assert.deepEqual(Buffer.from(decoded.chainKey), second);
    const again = proto.SenderKeyDistributionMessage.decode(proto.SenderKeyDistributionMessage.encode(decoded).finish());
    assert.equal(again.chainkeys.length, 2);
    assert.deepEqual(Buffer.from(again.chainKey), second);
    const single = proto.SenderKeyDistributionMessage.fromObject({ id: 9, chainKey: Buffer.from([9]) });
    assert.equal(single.chainKey.length, 1);
    assert.equal(single.chainkeys.length, 1);
    const singleDecoded = proto.SenderKeyDistributionMessage.decode(proto.SenderKeyDistributionMessage.encode(single).finish());
    assert.deepEqual(Buffer.from(singleDecoded.chainKey), Buffer.from([9]));
    assert.equal(singleDecoded.chainkeys.length, 1);
    const both = proto.SenderKeyDistributionMessage.fromObject({
        chainKey: Buffer.from([7]),
        chainkeys: [first, second]
    });
    assert.deepEqual(Buffer.from(both.chainKey), second);
    assert.equal(both.chainkeys.length, 2);
    const plain = proto.SenderKeyDistributionMessage.encode({ chainKey: Buffer.from([8]) }).finish();
    assert.deepEqual(Buffer.from(proto.SenderKeyDistributionMessage.decode(plain).chainKey), Buffer.from([8]));
});

test('ChatModeFutureProof.InternalPilotTrigger dan CompanionTestMessageThreadIdInput tersedia', () => {
    const trigger = proto.Message.ChatModeFutureProof.InternalPilotTrigger.create({});
    assert.equal(trigger instanceof proto.Message.ChatModeFutureProof.InternalPilotTrigger, true);
    assert.equal(proto.Message.ChatModeFutureProof.InternalPilotTrigger.getTypeUrl(), 'type.googleapis.com/proto.Message.ChatModeFutureProof.InternalPilotTrigger');
    const future = proto.Message.ChatModeFutureProof.fromObject({ internalPilot: {} });
    assert.equal(future.internalPilot instanceof proto.Message.ChatModeFutureProof.InternalPilotTrigger, true);
    const futureEncoded = proto.Message.ChatModeFutureProof.encode(future).finish();
    const futureDecoded = proto.Message.ChatModeFutureProof.decode(futureEncoded);
    assert.equal(futureDecoded.internalPilot instanceof proto.Message.ChatModeFutureProof.InternalPilotTrigger, true);
    assert.deepEqual(proto.Message.ChatModeFutureProof.toObject(futureDecoded), { internalPilot: {} });
    const input = proto.CompanionTestMessageThreadIdInput.create({});
    assert.equal(input instanceof proto.CompanionTestMessageThreadIdInput, true);
    assert.equal(proto.CompanionTestMessageThreadIdInput.getTypeUrl(), 'type.googleapis.com/proto.CompanionTestMessageThreadIdInput');
    const command = proto.LabyrinthWaCommand.fromObject({ companionTestMessageThreadIdInput: {} });
    assert.equal(command.companionTestMessageThreadIdInput instanceof proto.CompanionTestMessageThreadIdInput, true);
    const commandEncoded = proto.LabyrinthWaCommand.encode(command).finish();
    assert.equal(proto.LabyrinthWaCommand.decode(commandEncoded).companionTestMessageThreadIdInput instanceof proto.CompanionTestMessageThreadIdInput, true);
});

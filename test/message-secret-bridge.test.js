import assert from 'node:assert/strict';
import test from 'node:test';
import { randomBytes } from 'node:crypto';
import { encryptAddon } from '@rexxhayanasidev/wangcap-id-bridge';
import { proto } from '../WAProto/index.js';
import { decryptEventResponse, decryptMessageEdit, decryptPollVote } from '../src/messages/process.js';

const creatorJid = '6281111111111@s.whatsapp.net';
const senderJid = '6282222222222@s.whatsapp.net';
const msgId = '3EB0TESTMESSAGESECRET';
const encKey = randomBytes(32);
const encIv = randomBytes(12);

test('decryptPollVote memakai message_secret bridge', () => {
    const plaintext = proto.Message.PollVoteMessage.encode({ selectedOptions: [Buffer.from('opsi')] }).finish();
    const encPayload = encryptAddon(plaintext, encKey, encIv, msgId, creatorJid, senderJid, 'Poll Vote');
    const result = decryptPollVote({ encPayload, encIv }, { pollCreatorJid: creatorJid, pollMsgId: msgId, pollEncKey: encKey, voterJid: senderJid });
    assert.equal(Buffer.from(result.selectedOptions[0]).toString(), 'opsi');
});
test('decryptEventResponse memakai message_secret bridge', () => {
    const plaintext = proto.Message.EventResponseMessage.encode({ response: 1 }).finish();
    const encPayload = encryptAddon(plaintext, encKey, encIv, msgId, creatorJid, senderJid, 'Event Response');
    const result = decryptEventResponse({ encPayload, encIv }, { eventCreatorJid: creatorJid, eventMsgId: msgId, eventEncKey: encKey, responderJid: senderJid });
    assert.equal(result.response, 1);
});
test('decryptMessageEdit memakai message_secret bridge', () => {
    const plaintext = proto.Message.encode({ conversation: 'halo' }).finish();
    const encPayload = encryptAddon(plaintext, encKey, encIv, msgId, creatorJid, senderJid, 'Message Edit');
    const result = decryptMessageEdit({ encPayload, encIv }, { originalSenderJid: creatorJid, originalMsgId: msgId, editEncKey: encKey, editorJid: senderJid });
    assert.equal(result.conversation, 'halo');
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as voip from '../src/Voip/baileys-voip/dist/index.js';
import { parseCallOfferVoiceChat } from '../src/Socket/messages-recv.js';
import { encodeBinaryNode } from '../src/WABinary/index.js';
import { createVoipHost } from '../src/Voip/baileys-voip/dist/baileys-host.js';
import { loadEngine } from '../src/Voip/baileys-voip/dist/wasm.js';
import { issueTcTokenIfNeeded, readTcToken } from '../src/protocol/tc-token.js';

test('vendored baileys voip exposes the call surface', () => {
    for (const name of [
        'createCallManager',
        'CallManager',
        'IncomingCall',
        'Call',
        'CallStatus',
        'createAudioPlayer',
        'createAudioResource',
        'createVideoPlayer',
        'createVideoResource',
        'createCallManager'
    ]) {
        assert.equal(typeof voip[name], name === 'CallStatus' ? 'object' : 'function', name);
    }
    assert.equal(voip.SAMPLE_RATE, 16000);
    assert.equal(voip.FRAME_MS, 60);
});

const makeTokenStore = (initial = {}) => {
    const state = new Map(Object.entries(initial));
    return {
        state,
        async get(type, ids) {
            const result = {};
            for (const id of ids ?? []) {
                const key = `${type}:${id}`;
                if (state.has(key)) {
                    result[id] = state.get(key);
                }
            }
            return result;
        },
        async set(data) {
            for (const [type, records] of Object.entries(data)) {
                for (const [id, value] of Object.entries(records)) {
                    if (value === null) {
                        state.delete(`${type}:${id}`);
                    }
                    else {
                        state.set(`${type}:${id}`, value);
                    }
                }
            }
        }
    };
};

const makeTokenSock = keys => ({
    authState: { keys },
    signalRepository: {
        lidMapping: {
            getLIDForPN: async () => '123@lid',
            getPNForLID: async () => '456@s.whatsapp.net'
        }
    },
    serverProps: { lidTrustedTokenIssueToLid: false },
    issuePrivacyTokens: async () => ({
        tag: 'iq',
        attrs: {},
        content: [{
            tag: 'tokens',
            attrs: {},
            content: [{
                tag: 'token',
                attrs: { type: 'trusted_contact', jid: '456@s.whatsapp.net', t: '1700000000' },
                content: new Uint8Array([1, 2, 3])
            }]
        }]
    })
});

test('read tc token returns an unexpired stored token', async () => {
    const now = Math.floor(Date.now() / 1000);
    const keys = makeTokenStore({
        'tctoken:123@lid': { token: Buffer.from('abc'), timestamp: String(now) }
    });
    const token = await readTcToken(makeTokenSock(keys), '456@s.whatsapp.net');
    assert.deepEqual(Buffer.from(token), Buffer.from('abc'));
});

test('read tc token ignores an expired token', async () => {
    const keys = makeTokenStore({
        'tctoken:123@lid': { token: Buffer.from('abc'), timestamp: String(Math.floor(Date.now() / 1000) - 60 * 60 * 24 * 30) }
    });
    assert.equal(await readTcToken(makeTokenSock(keys), '456@s.whatsapp.net'), undefined);
});

test('issue tc token stores the sender timestamp', async () => {
    const keys = makeTokenStore();
    await issueTcTokenIfNeeded(makeTokenSock(keys), '456@s.whatsapp.net');
    const entry = keys.state.get('tctoken:123@lid');
    assert.deepEqual(Buffer.from(entry.token), Buffer.from([1, 2, 3]));
    assert.ok(Number(entry.senderTimestamp) > 0);
    const index = keys.state.get('tctoken:__index');
    assert.deepEqual(JSON.parse(Buffer.from(index.token).toString()), ['123@lid']);
});

test('vendor voip host builds from the elaina socket', async () => {
    const sock = {
        authState: { creds: { me: { id: '456:2@s.whatsapp.net', lid: '123:2@lid' }, account: null }, keys: makeTokenStore() },
        signalRepository: {
            lidMapping: {
                getLIDForPN: async () => '123@lid',
                getPNForLID: async () => '456@s.whatsapp.net',
                storeLIDPNMappings: async () => {},
                close() {}
            },
            encryptMessage: async () => ({ type: 'msg', ciphertext: new Uint8Array([1]) }),
            decryptMessage: async () => new Uint8Array([2]),
            migrateSession: async () => {}
        },
        ws: { isOpen: true, listenerCount: () => 0, on() {}, off() {} },
        ev: { on() {}, off() {} },
        getStatus: () => 'open',
        generateMessageTag: () => 'TAG',
        onUnexpectedError() {},
        getUSyncDevices: async () => [],
        assertSessions: async () => {},
        groupMetadata: async () => ({ participants: [] }),
        sendNode: async () => {},
        user: { id: '456:2@s.whatsapp.net', lid: '123:2@lid' }
    };
    const host = createVoipHost(sock, async () => ({ send() {}, close() {} }));
    assert.equal(host.ownLid(), '123:2@lid');
    assert.equal(host.ownPn(), '456:2@s.whatsapp.net');
    assert.equal(host.isConnected(), true);
    assert.equal(typeof host.watchAck('abc').promise.then, 'function');
    assert.equal(JSON.stringify(await host.userDevices([])), '[]');
});

test('vendor voip wasm engine loads', { timeout: 30000 }, async () => {
    const wasm = await loadEngine();
    assert.equal(typeof wasm.VoipEngine, 'function');
});

const makeGroupCallHarness = ({ participants = 33, groupCallMaxParticipants = 32 } = {}) => {
    const ws = Object.assign(new EventEmitter(), { isOpen: true });
    const ev = new EventEmitter();
    const sent = [];
    const hook = {};
    const sock = {
        ws,
        ev,
        authState: { creds: {} },
        signalRepository: { lidMapping: {} },
        serverProps: { groupCallMaxParticipants },
        logger: { error() {}, child() { return this; } },
        onUnexpectedError() {},
        setCallStanzaHandler(handler) {
            hook.handler = handler;
        },
        getStatus: () => 'open',
        async groupMetadata() {
            return { participants: Array.from({ length: participants }, (_, i) => ({ id: `${i}@s.whatsapp.net` })) };
        },
        async sendNode(node) {
            sent.push(node);
        }
    };
    const calls = [];
    let host;
    const makeHandle = id => ({
        id,
        peer: '123@g.us',
        creator: 'me@lid',
        phase: () => 'calling',
        groupState: () => undefined,
        waitEnded: () => new Promise(() => {}),
        nextEvent: async () => undefined,
        pullPcm: async () => undefined,
        pullVideo: async () => undefined,
        terminate: async () => 'notified'
    });
    const groupOffer = (groupJid, callId, video) => encodeBinaryNode({
        tag: 'call',
        attrs: { to: groupJid, id: `s-${callId}` },
        content: [{
            tag: 'offer',
            attrs: { 'call-id': callId, 'call-creator': 'me@lid', 'group-jid': groupJid },
            content: [
                { tag: 'audio', attrs: { enc: 'opus', rate: '16000' } },
                ...(video ? [{ tag: 'video', attrs: { enc: 'h.264' } }] : []),
                { tag: 'net', attrs: { medium: '3' } },
                { tag: 'group_info', attrs: {}, content: [{ tag: 'user', attrs: { jid: 'a@lid' } }] }
            ]
        }]
    });
    const engine = {
        async groupCall(targets, group, video, fps) {
            calls.push(['groupCall', targets, group, video, fps]);
            await host.sendNode(groupOffer(group ?? targets, 'c1', video));
            return makeHandle('group-1');
        },
        async groupCallById(group, video, fps) {
            calls.push(['groupCallById', group, video, fps]);
            await host.sendNode(groupOffer(group, 'c2', video));
            return makeHandle('group-2');
        },
        async ingest() {
            return engine.ingestResult ?? { ack: 'host', notices: [], controls: [] };
        },
        disconnect() {}
    };
    const manager = new voip.CallManager(
        sock,
        { dialRelay: async () => { throw new Error('no relay'); } },
        created => {
            host = created;
            return engine;
        }
    );
    manager.on('error', () => {});
    return { manager, calls, sent, engine, hook };
};

const offerNode = node => node.content.find(child => child.tag === 'offer');

test('large group calls drop video and inject a lightweight voice chat offer', async () => {
    const { manager, calls, sent } = makeGroupCallHarness({ participants: 33 });
    await manager.placeGroupCall('123@g.us');
    assert.deepEqual(calls[0], ['groupCallById', '123@g.us', false, undefined]);
    const offer = offerNode(sent[0]);
    assert.equal(offer.attrs.lightweight, '1');
    const silence = offer.content.find(child => child.tag === 'silence');
    assert.equal(silence.attrs.reason, 'vc_init');
    assert.equal(offer.content.some(child => child.tag === 'video'), false);
    assert.deepEqual(offer.content.map(child => child.tag), ['audio', 'silence', 'net', 'group_info']);
});

test('large group calls reject a video request', async () => {
    const { manager, calls } = makeGroupCallHarness({ participants: 33 });
    await assert.rejects(() => manager.placeGroupCall('123@g.us', { video: true }), /video calls are limited to 32/);
    assert.equal(calls.length, 0);
});

test('small group calls keep video and do not set lightweight', async () => {
    const { manager, calls, sent } = makeGroupCallHarness({ participants: 5 });
    await manager.placeGroupCall('123@g.us', { video: true });
    assert.deepEqual(calls[0], ['groupCallById', '123@g.us', true, undefined]);
    const offer = offerNode(sent[0]);
    assert.equal(offer.attrs.lightweight, undefined);
    assert.equal(offer.content.some(child => child.tag === 'silence'), false);
    assert.equal(offer.content.some(child => child.tag === 'video'), true);
});

test('selecting a small subset of a large group keeps a regular call', async () => {
    const { manager, calls, sent } = makeGroupCallHarness({ participants: 40 });
    await manager.placeGroupCall(['a@s.whatsapp.net'], { group: '123@g.us', video: true });
    assert.deepEqual(calls[0], ['groupCall', ['a@s.whatsapp.net'], '123@g.us', true, undefined]);
    const offer = offerNode(sent[0]);
    assert.equal(offer.attrs.lightweight, undefined);
    await assert.rejects(
        () => manager.placeGroupCall(Array.from({ length: 32 }, (_, i) => `${i}@s.whatsapp.net`), { group: '123@g.us' }),
        /group calls are limited to 32/
    );
});

test('group call limit follows the server prop up to 64', async () => {
    const raised = makeGroupCallHarness({ participants: 33, groupCallMaxParticipants: 40 });
    await raised.manager.placeGroupCall('123@g.us', { video: true });
    assert.deepEqual(raised.calls[0], ['groupCallById', '123@g.us', true, undefined]);
    const tooMany = makeGroupCallHarness({ participants: 65 });
    await assert.rejects(() => tooMany.manager.placeGroupCall('123@g.us'), /calls are limited to 64/);
    const explicit = makeGroupCallHarness({ participants: 5 });
    await explicit.manager.placeGroupCall('123@g.us', { voiceChat: true });
    assert.deepEqual(explicit.calls[0], ['groupCallById', '123@g.us', false, undefined]);
    const offer = offerNode(explicit.sent[0]);
    assert.equal(offer.attrs.lightweight, '1');
});

test('call offer voice chat parser reads lightweight and silence reasons', () => {
    assert.equal(parseCallOfferVoiceChat({ tag: 'offer', attrs: { lightweight: '1' } }).isVoiceChat, true);
    assert.equal(parseCallOfferVoiceChat({ tag: 'offer', attrs: {}, content: [{ tag: 'silence', attrs: { reason: 'vc_init' } }] }).isVoiceChat, true);
    assert.equal(parseCallOfferVoiceChat({ tag: 'offer', attrs: {}, content: [{ tag: 'silence', attrs: { reason: 'vc_wave_all' } }] }).isVoiceChat, true);
    assert.equal(parseCallOfferVoiceChat({ tag: 'offer', attrs: {}, content: [{ tag: 'silence', attrs: { reason: 'vc_wave' } }] }).isVoiceChat, false);
    assert.equal(parseCallOfferVoiceChat({ tag: 'offer', attrs: {} }).isVoiceChat, false);
});

test('incoming lightweight offer exposes voice chat on IncomingCall', async () => {
    const { manager, engine, hook } = makeGroupCallHarness({ participants: 5 });
    const incoming = [];
    manager.on('incoming', call => incoming.push(call));
    engine.ingestResult = {
        ack: 'host',
        notices: [],
        controls: [],
        call: {
            from: 'me@lid',
            stanza_id: 's1',
            offline: false,
            action: {
                type: 'offer',
                call_id: 'vc-1',
                call_creator: 'me@lid',
                group_jid: '123@g.us',
                is_group: true,
                is_video: false
            }
        }
    };
    const result = await hook.handler({
        tag: 'call',
        attrs: { to: '123@g.us', id: 's1' },
        content: [{
            tag: 'offer',
            attrs: { 'call-id': 'vc-1', 'call-creator': 'me@lid', 'group-jid': '123@g.us', lightweight: '1' },
            content: [{ tag: 'silence', attrs: { reason: 'vc_init' } }]
        }]
    });
    assert.deepEqual(result, { ack: 'baileys' });
    assert.equal(incoming.length, 1);
    assert.equal(incoming[0].isVoiceChat, true);
    assert.equal(incoming[0].silenceReason, 'vc_init');
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as voip from '../src/Voip/baileys-voip/dist/index.js';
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

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getCompanionPlatformId, getPairingCodePlatform } from '../src/auth/companion-reg.js';
import { downloadContentFromMessage, getUrlFromDirectPath, isWhatsAppMediaHost } from '../src/media/wa-media.js';
import { decodeMessageNode } from '../src/messages/decode.js';
import { buildButtonsMessage, buildReplyButtons } from '../src/messages/interactive.js';
import { MessageRetryManager } from '../src/messages/retry.js';
import { generateLoginNode } from '../src/protocol/validate-connection.js';
import { makeOfflineNodeProcessor } from '../src/Socket/offline.js';
import { proto } from '../WAProto/index.js';

const logger = {
    trace() { },
    debug() { },
    info() { },
    warn() { },
    error() { },
    fatal() { },
    child() { return this; }
};

const waitFor = async (check, timeoutMs = 1000) => {
    const start = Date.now();
    while (!check()) {
        if (Date.now() - start > timeoutMs) {
            throw new Error('timeout');
        }
        await new Promise(resolve => setTimeout(resolve, 5));
    }
};

test('pairing code platform falls back for custom browser names and OS', () => {
    assert.deepEqual(getPairingCodePlatform(['My App', 'Chrome', '1.0.0']), {
        id: getCompanionPlatformId(['Mac OS', 'Chrome', '1.0.0']),
        display: 'Chrome (Mac OS)'
    });
    assert.deepEqual(getPairingCodePlatform(['Ubuntu', 'My App', '22.04.4']), {
        id: getCompanionPlatformId(['Ubuntu', 'Chrome', '22.04.4']),
        display: 'Chrome (Ubuntu)'
    });
    assert.deepEqual(getPairingCodePlatform(['Windows', 'Firefox', '10']), {
        id: getCompanionPlatformId(['Windows', 'Firefox', '10']),
        display: 'Firefox (Windows)'
    });
    assert.deepEqual(getPairingCodePlatform(['Mac OS', 'Desktop', '14']), {
        id: getCompanionPlatformId(['Mac OS', 'Desktop', '14']),
        display: 'Desktop (Mac OS)'
    });
    assert.deepEqual(getPairingCodePlatform(['Chrome', 'Android', '']), {
        id: getCompanionPlatformId(['Chrome', 'Android', '']),
        display: 'Android (Chrome)'
    });
});

test('macOS Desktop login uses WEB_BROWSER while Windows Desktop keeps WIN32', () => {
    const base = {
        version: [2, 3000, 1],
        browser: ['Mac OS', 'Desktop', '14'],
        syncFullHistory: true
    };
    const mac = generateLoginNode('628111:1@s.whatsapp.net', base);
    assert.equal(mac.webInfo.webSubPlatform, proto.ClientPayload.WebInfo.WebSubPlatform.WEB_BROWSER);
    const win = generateLoginNode('628111:1@s.whatsapp.net', { ...base, browser: ['Windows', 'Desktop', '10'] });
    assert.equal(win.webInfo.webSubPlatform, proto.ClientPayload.WebInfo.WebSubPlatform.WIN32);
});

test('decodeMessageNode keeps status participant username and omits broadcast remote usernames', () => {
    const me = '628111@s.whatsapp.net';
    const status = decodeMessageNode({
        tag: 'message',
        attrs: {
            t: '1',
            from: 'status@broadcast',
            participant: '999@lid',
            addressing_mode: 'lid',
            username: 'alice',
            id: 'STATUS-1'
        },
        content: []
    }, me, me).fullMessage.key;
    assert.equal(status.remoteJidUsername, undefined);
    assert.equal(status.participantUsername, 'alice');
    const group = decodeMessageNode({
        tag: 'message',
        attrs: {
            t: '1',
            from: '123@g.us',
            participant: '999@lid',
            username: 'ignored',
            peer_recipient_username: 'ignored-peer',
            id: 'GROUP-1'
        },
        content: []
    }, me, me).fullMessage.key;
    assert.equal(group.remoteJidUsername, undefined);
});

test('offline processor survives sync throws and resumes after failure', async () => {
    const errors = [];
    const processed = [];
    let open = true;
    const processor = makeOfflineNodeProcessor(new Map([
        ['ok', node => processed.push(node.attrs.id)],
        ['syncThrow', () => { throw new Error('sync'); }],
        ['asyncReject', async () => { throw new Error('async'); }]
    ]), {
        isWsOpen: () => open,
        onUnexpectedError: (error, context) => errors.push([error.message, context]),
        yieldToEventLoop: async () => { }
    }, 2);
    processor.enqueue('ok', { attrs: { id: 'a' } });
    processor.enqueue('syncThrow', { attrs: {} });
    processor.enqueue('asyncReject', { attrs: {} });
    processor.enqueue('ok', { attrs: { id: 'b' } });
    await waitFor(() => processed.length === 2);
    assert.deepEqual(processed, ['a', 'b']);
    assert.equal(errors.length, 2);
    assert.match(errors[0][1], /syncThrow/);
    assert.match(errors[1][1], /asyncReject/);
    processor.enqueue('ok', { attrs: { id: 'c' } });
    await waitFor(() => processed.length === 3);
    assert.deepEqual(processed, ['a', 'b', 'c']);
});

test('retry manager deleteRecentMessage removes only one destination and tryIncrement caps', () => {
    const manager = new MessageRetryManager(logger, 2);
    manager.addRecentMessage('628111@s.whatsapp.net', 'MSG-1', { conversation: 'one' });
    manager.addRecentMessage('628222@s.whatsapp.net', 'MSG-1', { conversation: 'two' });
    manager.deleteRecentMessage('628111@s.whatsapp.net', 'MSG-1');
    assert.equal(manager.getRecentMessage('628111@s.whatsapp.net', 'MSG-1'), undefined);
    assert.ok(manager.getRecentMessage('628222@s.whatsapp.net', 'MSG-1'));
    assert.equal(manager.tryIncrement('MSG-1').proceed, true);
    assert.equal(manager.tryIncrement('MSG-1').proceed, true);
    assert.deepEqual(manager.tryIncrement('MSG-1'), { proceed: false, count: 2 });
    manager.restoreRetryCount('MSG-2', 4);
    assert.equal(manager.getRetryCount('MSG-2'), 4);
    manager.clear();
});

test('media host validation and direct path reject malformed targets', async () => {
    assert.equal(isWhatsAppMediaHost('mmg.whatsapp.net'), true);
    assert.equal(isWhatsAppMediaHost('a.whatsapp.net'), false);
    assert.equal(isWhatsAppMediaHost('evilwhatsapp.net'), false);
    assert.equal(getUrlFromDirectPath('/v/t62/abc'), 'https://mmg.whatsapp.net/v/t62/abc');
    assert.throws(() => getUrlFromDirectPath('//evil.example/path'), /Invalid media directPath/);
    await assert.rejects(
        downloadContentFromMessage({ mediaKey: Buffer.alloc(32), url: 'http://mmg.whatsapp.net/x' }, 'image'),
        /Invalid media directPath|Invalid media URL|Untrusted media URL|Media URL/
    );
    await assert.rejects(
        downloadContentFromMessage({ mediaKey: Buffer.alloc(32), url: 'https://evil.example/x' }, 'image'),
        /Untrusted media URL|not on a WhatsApp media host/
    );
});

test('retired buttons helpers throw a 400', async () => {
    await assert.rejects(buildButtonsMessage({ body: 'x', buttons: [] }, async () => ({})), /no longer sent/);
    assert.throws(() => buildReplyButtons([]), /no longer sent/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { USyncQuery } from '../src/WAUSync/USyncQuery.js';
import { USyncUser } from '../src/WAUSync/USyncUser.js';
import { USyncContactProtocol } from '../src/WAUSync/Protocols/USyncContactProtocol.js';
import { USyncUsernameProtocol } from '../src/WAUSync/Protocols/USyncUsernameProtocol.js';
import { normalizeUsernameJid, parseUsernameNotification } from '../src/username/notification.js';
import { validateUsername, isUsernamePin, displayUsername, stripUsernamePrefix } from '../src/username/index.js';
import { decodeMessageNode } from '../src/messages/decode.js';

const ME_ID = '628111@s.whatsapp.net';
const ME_LID = '111@lid';
const decodeKey = (attrs) => decodeMessageNode({ tag: 'message', attrs: { t: '1', ...attrs }, content: [] }, ME_ID, ME_LID).fullMessage.key;

test('username-in-message-key-parity-with-pn-lid', () => {
    const incoming = decodeKey({ id: 'U1', from: '999@lid', username: 'alice' });
    assert.equal(incoming.remoteJid, '999@lid');
    assert.equal(incoming.remoteJidUsername, 'alice');

    const outgoing = decodeKey({ id: 'U2', from: ME_ID, recipient: '999@lid', username: 'me', peer_recipient_username: 'alice' });
    assert.equal(outgoing.fromMe, true);
    assert.equal(outgoing.remoteJidUsername, 'alice');

    const outgoingOwnUsername = decodeKey({ id: 'U3', from: ME_ID, recipient: '999@lid', username: 'me' });
    assert.equal(outgoingOwnUsername.remoteJidUsername, undefined);

    const group = decodeKey({ id: 'U4', from: '123@g.us', participant: '999@lid', participant_username: 'alice', username: 'ignored' });
    assert.equal(group.remoteJidUsername, undefined);
    assert.equal(group.participantUsername, 'alice');
});

test('usync-username-query-nodes', () => {
    const q = new USyncQuery().withUsernameProtocol();
    q.withUser(new USyncUser().withId('628123@s.whatsapp.net'));
    const proto = q.protocols[0];
    assert.ok(proto instanceof USyncUsernameProtocol);
    assert.deepEqual(proto.getQueryElement(), { tag: 'username', attrs: {} });
    assert.equal(proto.getUserElement(q.users[0]), null);
});

test('usync-username-reverse-parse', () => {
    const q = new USyncQuery().withUsernameProtocol();
    q.withUser(new USyncUser().withId('628123@s.whatsapp.net'));
    q.withUser(new USyncUser().withId('628999@s.whatsapp.net'));
    const result = {
        tag: 'iq',
        attrs: { type: 'result' },
        content: [{ tag: 'usync', attrs: {}, content: [{ tag: 'list', attrs: {}, content: [
            { tag: 'user', attrs: { jid: '628123@s.whatsapp.net' }, content: [{ tag: 'username', attrs: {}, content: 'rexx' }] },
            { tag: 'user', attrs: { jid: '628999@s.whatsapp.net' }, content: [{ tag: 'username', attrs: {}, content: 'elaina' }] }
        ] }] }]
    };
    const parsed = q.parseUSyncQueryResult(result);
    const mapped = parsed.list
        .filter(a => typeof a.username === 'string' && a.username.length > 0)
        .map(({ username, id }) => ({ jid: id, username }));
    assert.deepEqual(mapped, [
        { jid: '628123@s.whatsapp.net', username: 'rexx' },
        { jid: '628999@s.whatsapp.net', username: 'elaina' }
    ]);
});

test('usync-contact-username-nodes', () => {
    const q = new USyncQuery().withContactProtocol();
    q.withUser(new USyncUser().withUsername('rexx').withUsernameKey('1234'));
    q.withUser(new USyncUser().withUsername('elaina'));
    const proto = q.protocols[0];
    assert.deepEqual(proto.getUserElement(q.users[0]), { tag: 'contact', attrs: { username: 'rexx', pin: '1234' } });
    assert.deepEqual(proto.getUserElement(q.users[1]), { tag: 'contact', attrs: { username: 'elaina' } });
});

test('username-validation', () => {
    assert.equal(validateUsername('rexx').isValid, true);
    assert.equal(validateUsername('@rexx').isValid, true);
    assert.equal(validateUsername('ab').isValid, false);
    assert.equal(validateUsername('1234').isValid, false);
    assert.equal(validateUsername('.rexx').isValid, false);
    assert.equal(validateUsername('www.rexx').isValid, false);
    assert.equal(validateUsername('rexx.com').isValid, false);
    assert.equal(validateUsername('whatsapp1').isValid, false);
    assert.equal(isUsernamePin('1234'), true);
    assert.equal(isUsernamePin('12'), false);
    assert.equal(displayUsername('rexx'), '@rexx');
    assert.equal(stripUsernamePrefix('@rexx'), 'rexx');
});

test('usync-username-user-element', () => {
    const proto = new USyncUsernameProtocol();
    assert.equal(proto.getUserElement(new USyncUser().withId('628123@s.whatsapp.net')), null);
    assert.deepEqual(proto.getUserElement(new USyncUser().withUsername('rexx')), {
        tag: 'username',
        attrs: { username: 'rexx' }
    });
});

test('usync-protocol-errors-are-partial', () => {
    const usernameProto = new USyncUsernameProtocol();
    const contactProto = new USyncContactProtocol();
    assert.deepEqual(usernameProto.parser({ tag: 'username', attrs: {}, content: [{ tag: 'error', attrs: { code: '404', text: 'not found' } }] }), {
        errorCode: '404',
        errorText: 'not found'
    });
    assert.deepEqual(contactProto.parser({ tag: 'contact', attrs: {}, content: [{ tag: 'error', attrs: { code: '401', text: 'denied' } }] }), {
        errorCode: '401',
        errorText: 'denied'
    });
    assert.deepEqual(contactProto.parser({ tag: 'contact', attrs: { type: 'in' } }), { type: 'in' });
    assert.deepEqual(contactProto.parser({ tag: 'contact', attrs: { type: 'out' } }), { type: 'out' });
});

test('usync-query-result-error-refresh', () => {
    const q = new USyncQuery().withUsernameProtocol().withContactProtocol();
    const parsed = q.parseUSyncQueryResult({
        attrs: { type: 'result' },
        content: [{
            tag: 'usync',
            attrs: {},
            content: [
                {
                    tag: 'result',
                    attrs: {},
                    content: [
                        { tag: 'username', attrs: { refresh: '3600' } },
                        { tag: 'contact', attrs: {}, content: [{ tag: 'error', attrs: { code: '401', text: 'denied', backoff: '5' } }] }
                    ]
                },
                {
                    tag: 'list',
                    attrs: {},
                    content: [{
                        tag: 'user',
                        attrs: { jid: '628123@s.whatsapp.net' },
                        content: [{ tag: 'username', attrs: {}, content: 'rexx' }]
                    }]
                }
            ]
        }]
    });
    assert.deepEqual(parsed.refresh, { username: 3600 });
    assert.deepEqual(parsed.error, { contact: { errorCode: 401, errorText: 'denied', errorBackoff: 5 } });
    assert.deepEqual(parsed.list, [{ username: 'rexx', id: '628123@s.whatsapp.net' }]);
});

test('usync-contact-addressing-mode', () => {
    const q = new USyncQuery().withContactProtocol('lid');
    assert.deepEqual(q.protocols[0].getQueryElement(), {
        tag: 'contact',
        attrs: { addressing_mode: 'lid' }
    });
    assert.equal(q.protocols[0].getUserElement(new USyncUser().withId('628123@s.whatsapp.net')), null);
});

test('username-notification-payloads', () => {
    assert.equal(normalizeUsernameJid('123456'), '123456@lid');
    assert.equal(normalizeUsernameJid('123456@lid'), '123456@lid');
    assert.equal(normalizeUsernameJid(''), null);

    const set = parseUsernameNotification('UsernameSetNotification', {
        xwa2_notify_username_on_change: { username: 'elaina', lid: '123456@lid' }
    });
    assert.equal(set.id, '123456@lid');
    assert.equal(set.username, 'elaina');
    assert.equal(set.self, false);

    const del = parseUsernameNotification('UsernameDeleteNotification', {
        xwa2_notify_username_delete: { lid: '123456@lid', display_name: 'Elaina' }
    });
    assert.equal(del.username, null);
    assert.equal(del.displayName, 'Elaina');

    const sideSub = parseUsernameNotification('UsernameUpdateNotification', {
        xwa2_notify_username_on_update_side_sub: { hash: 'abc123' }
    });
    assert.equal(sideSub.id, null);
    assert.equal(sideSub.hash, 'abc123');

    const sync = parseUsernameNotification('AccountSyncUsernameNotification', {
        xwa2_notify_wa_user: {
            lid_jid: '999@lid',
            username_info: { username: 'elaina', state: 'ACTIVE', pin: '1234', context: 'USER_INPUT' }
        }
    });
    assert.equal(sync.id, '999@lid');
    assert.equal(sync.username, 'elaina');
    assert.equal(sync.state, 'ACTIVE');
    assert.equal(sync.pin, '1234');
    assert.equal(sync.self, true);
    assert.equal(sync.hasInfo, true);

    const badPin = parseUsernameNotification('AccountSyncUsernameNotification', {
        xwa2_notify_wa_user: { lid_jid: '999@lid', username_info: { username: 'elaina', pin: '12' } }
    });
    assert.equal(badPin.pin, null);

    assert.equal(parseUsernameNotification('UsernameSetNotification', {}), null);
    assert.equal(parseUsernameNotification('UnknownNotification', {}), null);
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeNode } from '@rexxhayanasidev/wangcap-id-bridge';
import * as constants from '../src/WABinary/constants.js';
import { encodeBinaryNode } from '../src/WABinary/encode.js';

test('encodeBinaryNode memakai jalur Rust untuk payload besar', () => {
    const node = {
        tag: 'message',
        attrs: { to: '120363000000000000@g.us', id: '3EB0RUST', type: 'media' },
        content: [
            { tag: 'enc', attrs: { v: '2', type: 'pkmsg' }, content: new Uint8Array(2048) },
            { tag: 'enc', attrs: { v: '2', type: 'msg' }, content: new Uint8Array(2048) }
        ]
    };
    assert.equal(encodeBinaryNode(node).equals(Buffer.from(encodeNode(node))), true);
});

test('encodeBinaryNode mempertahankan atribut non-string lewat jalur JS', () => {
    const node = {
        tag: 'message',
        attrs: { to: '62811@s.whatsapp.net', id: '3EB0LEGACY', type: 'text', t: 1700000000 },
        content: []
    };
    const legacy = encodeBinaryNode(node, { TAGS: constants.TAGS, TOKEN_MAP: constants.TOKEN_MAP }, [0]);
    assert.equal(encodeBinaryNode(node).equals(legacy), true);
});

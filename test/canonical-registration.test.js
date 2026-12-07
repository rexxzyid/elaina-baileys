/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import assert from 'node:assert/strict';
import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { test } from 'node:test';
import {
    CANONICAL_ALGORITHM,
    CANONICAL_NONCE_INFO,
    parseCanonicalNoncePayload,
    parseEncryptionMetadata,
    readCanonicalRegistration
} from '../src/protocol/canonical-registration.js';

const buildMetadata = ({ advSecretKey, noisePublic, plaintext, algorithm = CANONICAL_ALGORITHM }) => {
    const key = Buffer.from(hkdfSync(
        'sha256',
        Buffer.from(advSecretKey, 'base64'),
        noisePublic,
        Buffer.from(CANONICAL_NONCE_INFO),
        32
    ));
    const nonce = randomBytes(12);
    const cipher = createCipheriv(CANONICAL_ALGORITHM, key, nonce);
    const encryptedData = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()]);
    return { nonce, encryptedData, authTag: cipher.getAuthTag(), algorithm };
};

const buildPairSuccess = ({ nonce, encryptedData, authTag, algorithm, encoded = false }) => {
    const encode = value => (encoded ? value.toString('base64') : value);
    return {
        tag: 'iq',
        attrs: { id: 'PAIR-1', type: 'result' },
        content: [
            {
                tag: 'pair-success',
                attrs: {},
                content: [
                    { tag: 'device', attrs: { jid: '628123@s.whatsapp.net', lid: '100000@lid' } },
                    { tag: 'biz', attrs: { name: 'Example' } },
                    {
                        tag: 'encryption-metadata',
                        attrs: { version: '1', algorithm },
                        content: [
                            { tag: 'encrypted_key', attrs: {}, content: Buffer.from('redacted') },
                            { tag: 'nonce', attrs: {}, content: encode(nonce) },
                            { tag: 'encrypted_data', attrs: {}, content: encode(encryptedData) },
                            { tag: 'auth_tag', attrs: {}, content: encode(authTag) }
                        ]
                    }
                ]
            }
        ]
    };
};

const read = (stanza, advSecretKey, noisePublic) => readCanonicalRegistration({
    pairSuccessNode: stanza.content[0],
    advSecretKey,
    noiseKey: { public: noisePublic }
});

test('encryption metadata is parsed from the pair-success stanza', () => {
    const advSecretKey = randomBytes(32).toString('base64');
    const noisePublic = randomBytes(32);
    const meta = buildMetadata({ advSecretKey, noisePublic, plaintext: '{"nonce":"a","fbid":1}' });
    const stanza = buildPairSuccess(meta);
    const parsed = parseEncryptionMetadata(stanza.content[0]);
    assert.equal(parsed.version, '1');
    assert.equal(parsed.algorithm, CANONICAL_ALGORITHM);
    assert.deepEqual(parsed.nonce, meta.nonce);
    assert.deepEqual(parsed.encrypted_data, meta.encryptedData);
    assert.deepEqual(parsed.auth_tag, meta.authTag);
    assert.equal(parsed.encrypted_key.toString(), 'redacted');
});

test('canonical nonce payload decrypts with the ADV secret and Noise key', () => {
    const advSecretKey = randomBytes(32).toString('base64');
    const noisePublic = randomBytes(32);
    const plaintext = JSON.stringify({
        nonce: 'nonce-value',
        fbid: '1234567890',
        timestamp: 1700000000,
        access_token: 'token-value'
    });
    const stanza = buildPairSuccess(buildMetadata({ advSecretKey, noisePublic, plaintext }));
    const canonical = read(stanza, advSecretKey, noisePublic);
    assert.equal(canonical.present, true);
    assert.equal(canonical.decrypted, true);
    assert.equal(canonical.error, null);
    assert.equal(canonical.payload.nonce, 'nonce-value');
    assert.equal(canonical.payload.fbid, '1234567890');
    assert.equal(canonical.payload.timestamp, 1700000000);
    assert.equal(canonical.payload.accessToken, 'token-value');
});

test('a missing access token is reported without failing decryption', () => {
    const advSecretKey = randomBytes(32).toString('base64');
    const noisePublic = randomBytes(32);
    const plaintext = JSON.stringify({ nonce: 'nonce-value', fbid: 42 });
    const stanza = buildPairSuccess(buildMetadata({ advSecretKey, noisePublic, plaintext }));
    const canonical = read(stanza, advSecretKey, noisePublic);
    assert.equal(canonical.decrypted, true);
    assert.equal(canonical.payload.accessToken, null);
    assert.equal(canonical.payload.timestamp, null);
    assert.equal(canonical.payload.fbid, '42');
});

test('base64 encoded metadata fields are decoded before decryption', () => {
    const advSecretKey = randomBytes(32).toString('base64');
    const noisePublic = randomBytes(32);
    const plaintext = JSON.stringify({ nonce: 'nonce-value', fbid: 7 });
    const stanza = buildPairSuccess({
        ...buildMetadata({ advSecretKey, noisePublic, plaintext }),
        encoded: true
    });
    const canonical = read(stanza, advSecretKey, noisePublic);
    assert.equal(canonical.decrypted, true);
    assert.equal(canonical.payload.fbid, '7');
});

test('a mismatched ADV secret fails without throwing', () => {
    const advSecretKey = randomBytes(32).toString('base64');
    const noisePublic = randomBytes(32);
    const stanza = buildPairSuccess(buildMetadata({
        advSecretKey,
        noisePublic,
        plaintext: JSON.stringify({ nonce: 'nonce-value', fbid: 1 })
    }));
    const canonical = read(stanza, randomBytes(32).toString('base64'), noisePublic);
    assert.equal(canonical.present, true);
    assert.equal(canonical.decrypted, false);
    assert.equal(canonical.payload, null);
    assert.ok(canonical.error);
});

test('an unsupported metadata algorithm is rejected before decryption', () => {
    const advSecretKey = randomBytes(32).toString('base64');
    const noisePublic = randomBytes(32);
    const stanza = buildPairSuccess({
        ...buildMetadata({ advSecretKey, noisePublic, plaintext: '{}' }),
        algorithm: 'rsa2048'
    });
    const canonical = read(stanza, advSecretKey, noisePublic);
    assert.equal(canonical.present, true);
    assert.equal(canonical.decrypted, false);
    assert.match(canonical.error, /unsupported encryption algorithm: rsa2048/);
});

test('a pair-success without encryption metadata is reported as absent', () => {
    const canonical = readCanonicalRegistration({
        pairSuccessNode: { tag: 'pair-success', attrs: {}, content: [] },
        advSecretKey: randomBytes(32).toString('base64'),
        noiseKey: { public: randomBytes(32) }
    });
    assert.equal(canonical.present, false);
    assert.equal(canonical.decrypted, false);
    assert.equal(canonical.payload, null);
});

test('nonce payload parsing rejects incomplete or malformed JSON', () => {
    assert.equal(parseCanonicalNoncePayload(Buffer.from('not json')), null);
    assert.equal(parseCanonicalNoncePayload(Buffer.from('{"fbid":"1"}')), null);
    assert.equal(parseCanonicalNoncePayload(Buffer.from('{"nonce":"a"}')), null);
    assert.equal(parseCanonicalNoncePayload(Buffer.from('{"nonce":"","fbid":"1"}')), null);
    assert.deepEqual(
        parseCanonicalNoncePayload(Buffer.from('{"nonce":"a","fbid":"1","access_token":""}')),
        { nonce: 'a', fbid: '1', timestamp: null, accessToken: null }
    );
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { proto } from '../WAProto/index.js';
import { NOISE_MODE, NOISE_WA_HEADER, WA_CERT_DETAILS } from '../src/Defaults/index.js';
import { Curve, aesEncryptGCM, hkdf, sha256 } from '../src/crypto/index.js';
import { makeNoiseHandler } from '../src/protocol/noise.js';
import { decodeBinaryNode, decompressingIfRequired, encodeBinaryNode } from '../src/WABinary/index.js';
import {
    ArgoError,
    ArgoLabel,
    ArgoWire,
    decodeArgoMessage,
    decodeArgoWireType,
    encodeArgoHeader,
    encodeArgoMessage
} from '../src/protocol/argo.js';

const silentLogger = {
    level: 'silent',
    child() { return this; },
    trace() {},
    debug() {},
    info() {},
    warn() {},
    error() {}
};

function buildServerHello({ clientEphemeralPublic, rootKeyPair, serverStaticKeyPair, leafKey }) {
    const serverEphemeral = Curve.generateKeyPair();
    const intermediateKeyPair = Curve.generateKeyPair();

    const modeBuf = Buffer.from(NOISE_MODE);
    let hash = modeBuf.byteLength === 32 ? modeBuf : sha256(modeBuf);
    let salt = hash;
    let encKey = hash;
    let counter = 0;

    const auth = (buf) => {
        hash = sha256(Buffer.concat([hash, Buffer.from(buf)]));
    };
    const mix = (buf) => {
        const key = hkdf(Buffer.from(buf), 64, { salt, info: '' });
        salt = key.subarray(0, 32);
        encKey = key.subarray(32);
        counter = 0;
    };
    const encrypt = (plaintext) => {
        const iv = new ArrayBuffer(12);
        new DataView(iv).setUint32(8, counter++);
        const ct = aesEncryptGCM(plaintext, encKey, new Uint8Array(iv), hash);
        auth(ct);
        return ct;
    };

    auth(NOISE_WA_HEADER);
    auth(clientEphemeralPublic);
    auth(serverEphemeral.public);
    mix(Curve.sharedKey(serverEphemeral.private, clientEphemeralPublic));

    const staticEnc = encrypt(serverStaticKeyPair.public);
    mix(Curve.sharedKey(serverStaticKeyPair.private, clientEphemeralPublic));

    const intermediateDetails = proto.CertChain.NoiseCertificate.Details.encode({
        serial: 1,
        issuerSerial: WA_CERT_DETAILS.SERIAL,
        key: intermediateKeyPair.public
    }).finish();
    const intermediateSignature = Curve.sign(rootKeyPair.private, intermediateDetails);

    const leafDetails = proto.CertChain.NoiseCertificate.Details.encode({
        serial: 2,
        issuerSerial: 1,
        key: leafKey
    }).finish();
    const leafSignature = Curve.sign(intermediateKeyPair.private, leafDetails);

    const certChainBytes = proto.CertChain.encode({
        intermediate: { details: intermediateDetails, signature: intermediateSignature },
        leaf: { details: leafDetails, signature: leafSignature }
    }).finish();

    const payloadEnc = encrypt(certChainBytes);
    return {
        serverHello: {
            ephemeral: serverEphemeral.public,
            static: staticEnc,
            payload: payloadEnc
        }
    };
}

test('noise processHandshake accepts matching leaf certificate key and rejects MITM key mismatch', () => {
    const origRootPublicKey = WA_CERT_DETAILS.PUBLIC_KEY;
    const rootKeyPair = Curve.generateKeyPair();
    WA_CERT_DETAILS.PUBLIC_KEY = Buffer.from(rootKeyPair.public);

    try {
        const clientEphemeral = Curve.generateKeyPair();
        const clientNoise = Curve.generateKeyPair();
        const serverStatic = Curve.generateKeyPair();

        const validNoise = makeNoiseHandler({
            keyPair: clientEphemeral,
            NOISE_HEADER: NOISE_WA_HEADER,
            logger: silentLogger
        });
        const validHello = buildServerHello({
            clientEphemeralPublic: clientEphemeral.public,
            rootKeyPair,
            serverStaticKeyPair: serverStatic,
            leafKey: serverStatic.public
        });
        const keyEnc = validNoise.processHandshake(validHello, clientNoise);
        assert.ok(Buffer.isBuffer(keyEnc) || keyEnc instanceof Uint8Array);

        const attackerStatic = Curve.generateKeyPair();
        const mitmNoise = makeNoiseHandler({
            keyPair: clientEphemeral,
            NOISE_HEADER: NOISE_WA_HEADER,
            logger: silentLogger
        });
        const mitmHello = buildServerHello({
            clientEphemeralPublic: clientEphemeral.public,
            rootKeyPair,
            serverStaticKeyPair: attackerStatic,
            leafKey: serverStatic.public
        });
        assert.throws(
            () => mitmNoise.processHandshake(mitmHello, clientNoise),
            /noise leaf certificate key mismatch/
        );

        const missingLeafKeyNoise = makeNoiseHandler({
            keyPair: clientEphemeral,
            NOISE_HEADER: NOISE_WA_HEADER,
            logger: silentLogger
        });
        const missingLeafKeyHello = buildServerHello({
            clientEphemeralPublic: clientEphemeral.public,
            rootKeyPair,
            serverStaticKeyPair: serverStatic,
            leafKey: Buffer.alloc(0)
        });
        assert.throws(
            () => missingLeafKeyNoise.processHandshake(missingLeafKeyHello, clientNoise),
            /invalid noise leaf certificate key/
        );

        assert.throws(
            () => validNoise.processHandshake({ serverHello: {} }, clientNoise),
            /invalid noise server hello/
        );
    }
    finally {
        WA_CERT_DETAILS.PUBLIC_KEY = origRootPublicKey;
    }
});

test('noise decodeFrame serializes concurrent compressed frames without reordering or corruption', async () => {
    const keyPair = Curve.generateKeyPair();
    const sharedSecret = Buffer.alloc(32, 0x42);

    const receiver = makeNoiseHandler({
        keyPair,
        NOISE_HEADER: NOISE_WA_HEADER,
        logger: silentLogger
    });

    const modeBuf = Buffer.from(NOISE_MODE);
    const initSalt = modeBuf.byteLength === 32 ? modeBuf : sha256(modeBuf);
    const [mixedSalt] = (() => {
        const k = hkdf(sharedSecret, 64, { salt: initSalt, info: '' });
        return [k.subarray(0, 32), k.subarray(32)];
    })();
    const transportKeys = hkdf(Buffer.alloc(0), 64, { salt: mixedSalt, info: '' });
    const serverWriteKey = transportKeys.subarray(32);

    receiver.mixIntoKey(sharedSecret);
    await receiver.finishInit();

    const frameCount = 24;
    const encryptedFrames = [];
    for (let i = 0; i < frameCount; i++) {
        const rawNode = encodeBinaryNode({
            tag: 'iq',
            attrs: { id: `frame-${i}`, type: 'result' },
            content: Buffer.from(`payload-${i}-${'x'.repeat(256)}`)
        });
        const compressedPayload = Buffer.concat([Buffer.from([2]), deflateSync(rawNode.subarray(1))]);
        const iv = new ArrayBuffer(12);
        new DataView(iv).setUint32(8, i);
        const ciphertext = aesEncryptGCM(compressedPayload, serverWriteKey, new Uint8Array(iv), Buffer.alloc(0));
        const len = ciphertext.byteLength;
        const header = Buffer.from([(len >>> 16) & 0xff, (len >>> 8) & 0xff, len & 0xff]);
        encryptedFrames.push(Buffer.concat([header, ciphertext]));
    }

    const wireStream = Buffer.concat(encryptedFrames);
    const chunks = [];
    for (let offset = 0; offset < wireStream.length; offset += 37) {
        chunks.push(wireStream.subarray(offset, offset + 37));
    }

    const received = [];
    await Promise.all(chunks.map(chunk => receiver.decodeFrame(chunk, frame => {
        received.push(frame.attrs.id);
    })));

    assert.equal(received.length, frameCount);
    assert.deepEqual(
        received,
        Array.from({ length: frameCount }, (_, i) => `frame-${i}`)
    );

    const badFrame = Buffer.concat([Buffer.from([0, 0, 20]), Buffer.alloc(20, 0xff)]);
    await assert.rejects(() => receiver.decodeFrame(badFrame, () => {}));

    const recoveryNode = encodeBinaryNode({ tag: 'iq', attrs: { id: 'after-error', type: 'result' } });
    const recoveryPayload = Buffer.concat([Buffer.from([2]), deflateSync(recoveryNode.subarray(1))]);
    const iv = new ArrayBuffer(12);
    new DataView(iv).setUint32(8, frameCount + 1);
    const recoveryCt = aesEncryptGCM(recoveryPayload, serverWriteKey, new Uint8Array(iv), Buffer.alloc(0));
    const recoveryLen = recoveryCt.byteLength;
    const recoveryFrame = Buffer.concat([
        Buffer.from([(recoveryLen >>> 16) & 0xff, (recoveryLen >>> 8) & 0xff, recoveryLen & 0xff]),
        recoveryCt
    ]);
    let recoveredId = null;
    await receiver.decodeFrame(recoveryFrame, frame => {
        recoveredId = frame.attrs.id;
    });
    assert.equal(recoveredId, 'after-error');
});

test('WABinary decompressingIfRequired enforces maxOutputLength, empty frame, and max node depth', async () => {
    await assert.rejects(() => decompressingIfRequired(Buffer.alloc(0)), /empty binary frame/);

    const validRaw = encodeBinaryNode({
        tag: 'iq',
        attrs: { id: 'ok-1', type: 'get' }
    });
    const validCompressed = Buffer.concat([Buffer.from([2]), deflateSync(validRaw.subarray(1))]);
    const decoded = await decodeBinaryNode(validCompressed);
    assert.equal(decoded.tag, 'iq');
    assert.equal(decoded.attrs.id, 'ok-1');

    const hugePlain = Buffer.alloc(2 * 1024 * 1024, 0x41);
    const bomb = Buffer.concat([Buffer.from([2]), deflateSync(hugePlain)]);
    await assert.rejects(
        () => decompressingIfRequired(bomb, 64 * 1024),
        (err) => err?.code === 'ERR_BUFFER_TOO_LARGE' || /Cannot create a Buffer larger|maxOutputLength|length/i.test(String(err?.message))
    );

    let nested = { tag: 'item', attrs: {} };
    for (let i = 0; i < 70; i++) {
        nested = { tag: 'item', attrs: {}, content: [nested] };
    }
    const deepBinary = encodeBinaryNode(nested);
    await assert.rejects(
        () => decodeBinaryNode(deepBinary),
        /maximum binary node depth exceeded/
    );
});

test('argo decoder enforces maxDepth and blocks prototype pollution keys', () => {
    const header = encodeArgoHeader({ selfDescribing: true, inlineEverything: true });

    const encodeZigZagByte = (n) => {
        const zz = n >= 0 ? n * 2 : (-n * 2) - 1;
        return zz;
    };

    const deepBytes = [header];
    const nesting = 80;
    for (let i = 0; i < nesting; i++) {
        deepBytes.push(Buffer.from([encodeZigZagByte(ArgoLabel.SELF_DESCRIBING.LIST), encodeZigZagByte(1)]));
    }
    deepBytes.push(Buffer.from([encodeZigZagByte(ArgoLabel.SELF_DESCRIBING.NULL)]));
    const deepPayload = Buffer.concat(deepBytes);

    assert.throws(
        () => decodeArgoMessage(deepPayload),
        (err) => err instanceof ArgoError && /maximum decode depth exceeded/.test(err.message)
    );

    const protoObj = Object.create(null);
    protoObj.__proto__ = { polluted: true };
    const encodedProto = encodeArgoMessage(protoObj, null, { selfDescribing: true, inlineEverything: true });
    assert.throws(
        () => decodeArgoMessage(encodedProto),
        (err) => err instanceof ArgoError && /forbidden object key: __proto__/.test(err.message)
    );
    assert.equal(({}).polluted, undefined);

    const ctorObj = Object.create(null);
    ctorObj.constructor = 'bad';
    const encodedCtor = encodeArgoMessage(ctorObj, null, { selfDescribing: true, inlineEverything: true });
    assert.throws(
        () => decodeArgoMessage(encodedCtor),
        (err) => err instanceof ArgoError && /forbidden object key: constructor/.test(err.message)
    );

    const wtHeader = encodeArgoHeader({ inlineEverything: true });
    const deepWireType = Buffer.concat([
        wtHeader,
        ...Array.from({ length: 80 }, () => Buffer.from([encodeZigZagByte(ArgoLabel.WIRE_TYPE.ARRAY)])),
        Buffer.from([encodeZigZagByte(ArgoLabel.WIRE_TYPE.STRING)])
    ]);
    assert.throws(
        () => decodeArgoWireType(deepWireType),
        (err) => err instanceof ArgoError && /maximum decode depth exceeded/.test(err.message)
    );

    const recordWt = ArgoWire.record([ArgoWire.field('ok', ArgoWire.string(), false)]);
    const validBuf = encodeArgoMessage({ ok: 'hello' }, recordWt, { inlineEverything: true });
    assert.deepEqual(decodeArgoMessage(validBuf, recordWt), { ok: 'hello' });
});

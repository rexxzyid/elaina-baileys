import assert from 'node:assert/strict';
import { createDecipheriv, createHash } from 'node:crypto';
import { test } from 'node:test';
import {
    FCM_CONFIG,
    buildRegister3Body,
    decodeCheckinResponse,
    encodeCheckinRequest,
    generateFid,
    getFcmPushToken,
    parseDurationSeconds,
    register3Once
} from '../src/native/fcm.js';
import {
    buildLoginRequest,
    encodeVarint,
    extractCode,
    pbDecode
} from '../src/native/fcm-mcs.js';
import * as plist from '../src/native/plist.js';
import {
    ApnsCourierConnection,
    F_NOTIFICATION_PAYLOAD,
    decodeFields,
    encodeFrame,
    extractRegCode,
    first,
    parseBag
} from '../src/native/apns-courier.js';
import {
    buildFdfeHeaders,
    decodeFields as decodePlayFields,
    pickAbiSplit
} from '../src/native/play-store.js';
import {
    EMPTY_BODY,
    attestBody,
    attestationFields,
    generateGaToken,
    generateGgToken,
    generateGpiaJws,
    generateGsToken,
    generateIntegrityPayload,
    generateGiToken,
    generateGpiaToken,
    generateGpToken,
    isAttestationEnabled
} from '../src/native/attestation.js';
import {
    encodeSession,
    decodeSession,
    generateCsr,
    newKeyPair,
    parseActivationResponse,
    buildActivationBody,
    buildActivationInfo
} from '../src/native/apns.js';

const fixed64 = (num, value) => {
    const tag = Buffer.from([(num << 3) | 1]);
    const data = Buffer.alloc(8);
    data.writeBigUInt64LE(value);
    return Buffer.concat([tag, data]);
};

test('FCM checkin encode/decode and FID helpers work', () => {
    const req = encodeCheckinRequest();
    assert.ok(req.length > 20);
    const response = Buffer.concat([fixed64(7, 123456n), fixed64(8, 99999n)]);
    const decoded = decodeCheckinResponse(response);
    assert.equal(decoded.androidId, 123456n);
    assert.equal(decoded.securityToken, 99999n);
    const fid = generateFid();
    assert.equal(fid.length, 22);
    assert.match(fid, /^[A-Za-z0-9_-]+$/);
    assert.equal(parseDurationSeconds('604800s'), 604800);
    assert.equal(parseDurationSeconds('bad'), 0);
    const body = buildRegister3Body(FCM_CONFIG.personal, {
        androidId: '1',
        fid: 'fid',
        fisAuthToken: 'auth'
    }).toString('utf8');
    assert.ok(body.includes('app=com.whatsapp'));
    assert.ok(body.includes('X-appid=fid'));
});

test('FCM token flow calls checkin, FIS and register3', async () => {
    const checkinBody = Buffer.concat([fixed64(7, 222n), fixed64(8, 333n)]);
    const calls = [];
    const fetchImpl = async (url, opts) => {
        calls.push({ url, opts });
        if (url.includes('/checkin')) return new Response(checkinBody, { status: 200 });
        if (url.includes('firebaseinstallations')) {
            return new Response(JSON.stringify({
                fid: 'fid-abc',
                authToken: { token: 'fis-auth', expiresIn: '604800s' },
                refreshToken: 'refresh'
            }), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        if (url.includes('/c2dm/register3')) return new Response('token=fcm-token-xyz\n', { status: 200 });
        return new Response('not found', { status: 404 });
    };
    const store = {};
    const token = await getFcmPushToken(store, { os: 'android' }, { fetchImpl });
    assert.equal(token, 'fcm-token-xyz');
    assert.equal(store.fcm.androidId, '222');
    assert.equal(store.fcm.securityToken, '333');
    assert.equal(store.fcm.fid, 'fid-abc');
    assert.equal(store.fcm.token, 'fcm-token-xyz');
    assert.equal(calls.length, 3);
    const cached = await getFcmPushToken(store, { os: 'android' }, { fetchImpl });
    assert.equal(cached, 'fcm-token-xyz');
    assert.equal(calls.length, 3);
});

test('FCM register3 parses Error and token lines', async () => {
    const fetchImpl = async () => new Response('Error=PHONE_REGISTRATION_ERROR\n', { status: 200 });
    const res = await register3Once(FCM_CONFIG.personal, {
        androidId: '1',
        securityToken: '2',
        fid: 'f',
        fisAuthToken: 'a'
    }, { fetchImpl });
    assert.equal(res.error, 'PHONE_REGISTRATION_ERROR');
    assert.equal(res.retryable, true);
});

test('MCS protobuf helpers encode login, decode stanzas and extract code', () => {
    const login = buildLoginRequest({ androidId: '123', securityToken: '456', persistentIds: ['pid-0'] });
    const decoded = pbDecode(login);
    assert.equal(Buffer.from(decoded[3]).toString(), '123');
    assert.equal(Buffer.from(decoded[5]).toString(), '456');
    assert.ok(decoded[10]);
    const enc = (s) => Buffer.concat([Buffer.from([0x0a, s.length & 0x7f]), Buffer.from(s)]);
    const inner = Buffer.concat([
        Buffer.from([0x0a, 17]), Buffer.from('registration_code'),
        Buffer.from([0x12, 6]), Buffer.from('654321')
    ]);
    const payload = Buffer.concat([
        Buffer.from([0x3a, inner.length]), inner,
        Buffer.from([0x4a, 5]), Buffer.from('pid-1')
    ]);
    const pids = [];
    assert.equal(extractCode(payload, pids), '654321');
    assert.deepEqual(pids, ['pid-1']);
    assert.ok(enc('x').length > 1);
    assert.ok(encodeVarint(300).length > 1);
});

test('plist writer/parser round-trips APNs structures', () => {
    const value = {
        name: 'test',
        flag: true,
        count: 42,
        blob: Buffer.from('binary'),
        list: ['a', 'b'],
        nested: { key: 'value' }
    };
    const xml = plist.writeXml(value);
    const parsed = plist.parse(xml);
    assert.equal(parsed.name, 'test');
    assert.equal(parsed.flag, true);
    assert.equal(parsed.count, 42);
    assert.deepEqual(parsed.blob, Buffer.from('binary'));
    assert.deepEqual(parsed.list, ['a', 'b']);
    assert.equal(parsed.nested.key, 'value');
    const inner = plist.writeXml({
        APNSCourierHostcount: '3',
        APNSCourierHostname: 'courier.push.apple.com'
    });
    const outer = plist.writeXml({ bag: Buffer.from(inner) });
    const bag = parseBag(Buffer.from(outer));
    assert.deepEqual(bag, { hostCount: 3, hostname: 'courier.push.apple.com' });
});

test('APNs courier framing, token extraction, CSR and activation parsing work', () => {
    const frame = encodeFrame(30, [[1, Buffer.from([0])], [3, Buffer.from('tok')]]);
    assert.equal(frame[0], 30);
    const payload = frame.subarray(5);
    const fields = decodeFields(payload);
    assert.deepEqual(first(fields, 3), Buffer.from('tok'));
    const packet = { fields: new Map([[F_NOTIFICATION_PAYLOAD, [Buffer.from(JSON.stringify({ regcode: '778899' }))]]]) };
    assert.equal(extractRegCode(packet), '778899');
    const pair = newKeyPair();
    const csr = generateCsr(pair);
    assert.ok(csr.toString().includes('-----BEGIN CERTIFICATE REQUEST-----'));
    const info = buildActivationInfo(csr);
    const activationBody = buildActivationBody(info);
    assert.ok(activationBody.includes('ActivationInfoComplete'));
    const activationXml = `<html><Protocol>${plist.writeXml({
        'device-activation': {
            'activation-record': { DeviceCertificate: Buffer.from('device-cert') }
        }
    })}</Protocol></html>`;
    assert.deepEqual(parseActivationResponse(activationXml), Buffer.from('device-cert'));
    const session = {
        privateKeyDer: Buffer.alloc(10, 1),
        publicKeyDer: Buffer.alloc(10, 2),
        deviceCertificate: Buffer.alloc(10, 3),
        deviceToken: Buffer.alloc(4, 4)
    };
    const encoded = encodeSession(session);
    const decoded = decodeSession(encoded);
    assert.deepEqual(decoded.deviceCertificate, session.deviceCertificate);
    assert.deepEqual(decoded.deviceToken, session.deviceToken);
    assert.ok(ApnsCourierConnection);
});

test('Play Store helpers decode protobuf fields and pick ABI split', () => {
    const raw = Buffer.concat([
        Buffer.from([0x08, 0x96, 0x01]),
        Buffer.from([0x12, 3]), Buffer.from('abc')
    ]);
    const fields = decodePlayFields(raw);
    assert.equal(fields.get(1)[0], 150);
    assert.equal(fields.get(2)[0].toString(), 'abc');
    const split = pickAbiSplit([
        { name: 'split_config.arm64_v8a.apk', url: 'u1' },
        { name: 'split_config.xxhdpi.apk', url: 'u2' }
    ]);
    assert.equal(split.url, 'u1');
    const headers = buildFdfeHeaders({ authToken: 't', userAgent: 'ua', gsfId: 'id', dfeCookie: 'c' });
    assert.equal(headers.Authorization, 'Bearer t');
    assert.equal(headers['X-DFE-Device-Id'], 'id');
});

const decryptAttestationBlob = (blob, authKeyRaw) => {
    const key = createHash('sha256').update(Buffer.from(authKeyRaw.toString('base64'))).digest();
    const buf = Buffer.from(blob, 'base64');
    const iv = buf.subarray(0, 16);
    const decipher = createDecipheriv('aes-256-cbc', key, iv);
    return JSON.parse(Buffer.concat([decipher.update(buf.subarray(16)), decipher.final()]).toString('utf8'));
};

test('attestation software tokens and integrity blobs match expected envelopes', async () => {
    const previous = process.env.WA_FRIDA_HOST;
    delete process.env.WA_FRIDA_HOST;
    try {
        assert.equal(isAttestationEnabled(), false);
        const gs = JSON.parse(decodeURIComponent(generateGsToken()));
        const envelope = Buffer.from(gs.em, 'base64url');
        assert.ok(envelope.length > 48);
        const ga = JSON.parse(decodeURIComponent(generateGaToken(Buffer.alloc(32, 1))));
        assert.ok(ga.bi && ga.ap > ga.ai && ga.ai > ga.ae && ga.mp === false);
        const gg = decryptAttestationBlob(decodeURIComponent(generateGgToken(Buffer.alloc(32, 1), 1003, 'undefined')), Buffer.alloc(32, 1));
        assert.equal(gg._ic, 1003);
        assert.equal(gg._it, 'undefined');
        const material = {
            packageName: 'com.whatsapp',
            classesDexSha256: Buffer.alloc(32, 1),
            apkSize: 5555,
            apkSha256Full: Buffer.alloc(32, 2),
            apkSha256First10M: Buffer.alloc(32, 3),
            certificates: [Buffer.from('cert')],
            nativeLibSha256: Buffer.alloc(32, 4),
            gpHash: 'gp'
        };
        const install = { did: 'BUILD.INCR', sourceDir: '/data/app/base.apk' };
        const authKey = Buffer.alloc(32, 9);
        assert.ok(generateGpToken(material));
        assert.ok(generateGiToken(authKey, material, install));
        assert.ok(generateGpiaToken(authKey, material, install, 0, 'token'));
        const payload = generateIntegrityPayload({
            authKeyRaw: authKey,
            material,
            aid: 'aid-123',
            serverNonce: 'nonce-1'
        });
        const status = decryptAttestationBlob(payload, authKey);
        assert.equal(status.aid, 'aid-123');
        assert.equal(status._n, 'nonce-1');
        assert.deepEqual(status._ge, { sb: false, sv: false });
        assert.equal(status._gp, 'gp');
        const jws = decryptAttestationBlob(generateGpiaJws({
            authKeyRaw: authKey,
            material,
            token: 'jws-token',
            nonce: 'ignored',
            serverNonce: 'nonce-2',
            code: 0,
            retries: 1
        }), authKey);
        assert.equal(jws.token, 'jws-token');
        assert.equal(jws.nonce, 'nonce-2');
        assert.equal(jws.retries, 1);
        const fields = await attestationFields({ os: 'android' }, 'nonce-b64', {
            authKeyRaw: authKey,
            apkMaterial: material,
            install,
            pushToken: 'push'
        });
        assert.ok(fields.includes('_gs'));
        assert.ok(fields.includes('gpia'));
        assert.ok(fields.includes('push_token'));
        assert.deepEqual(await attestBody('abc', { os: 'android' }, { noisePubB64: 'x' }), EMPTY_BODY);
    }
    finally {
        if (previous === undefined) delete process.env.WA_FRIDA_HOST;
        else process.env.WA_FRIDA_HOST = previous;
    }
});

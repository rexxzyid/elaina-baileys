import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
    buildEncBody,
    buildForm,
    buildPayload,
    checkIfRegistered,
    checkNumberStatus,
    computeRegistrationToken,
    createNativeStore,
    encryptPayload,
    fetchIosVersion,
    getInstallIdentity,
    getRequestVerificationCodeParameters,
    loadNativeStore,
    nativeStoreToAuthCreds,
    reorderRegistrationPairs,
    requestSmsCode,
    saveNativeStore,
    sendRequest,
    verifyCode,
    CODE_PARAM_ORDER,
    clearVersionCache
} from '../src/native/registration.js';
import { getCountryMeta, parsePhone } from '../src/native/country-meta.js';
import {
    computeToken,
    deriveSecretKey,
    materialToJson,
    parseManifest,
    permissionsHash,
    readZipDirectory,
    extractMaterial
} from '../src/native/android-apk.js';
import { zipSync, strToU8 } from 'fflate';

const fakeApkMaterial = () => {
    const logo = Buffer.from('logo-bytes');
    const secretKey = deriveSecretKey('com.whatsapp', logo);
    return {
        packageName: 'com.whatsapp',
        secretKey,
        classesDexMd5: Buffer.alloc(16, 2),
        classesDexSha256: Buffer.alloc(32, 3),
        apkSize: 123456,
        apkSha256Full: Buffer.alloc(32, 4),
        apkSha256First10M: Buffer.alloc(32, 5),
        gpHash: 'gp-hash',
        nativeLibSha256: Buffer.alloc(32, 6),
        certificates: [Buffer.from('cert-der')],
        apkVersion: '2.27.2.2',
        apkVersionCode: 1
    };
};

test('registration store creation, token and payload shapes work for iOS', async () => {
    const store = createNativeStore('6281234567890', {
        name: 'Elaina',
        device: 'iphone18promax',
        env: {}
    });
    assert.equal(store.phoneNumber, '6281234567890');
    assert.equal(store.device.os, 'ios');
    assert.equal(store.registered, false);
    assert.equal(store.signedPreKey.signature.length, 64);
    const token = computeRegistrationToken(store, '2.26.49.75', '81234567890');
    assert.match(token, /^[0-9a-f]{32}$/);
    const payload = await buildPayload(store, '2.26.49.75', true, ['method', 'sms'], '/code', {
        skipPush: true,
        skipAttestation: true
    });
    assert.match(payload, /^cc=62&in=81234567890&type=0/);
    assert.match(payload, /authkey=/);
    assert.match(payload, /method=sms/);
    assert.match(payload, /token=/);
    const exist = await buildPayload(store, '2.26.49.75', false, null, '/exist', {
        pushToken: 'push-token-1',
        skipAttestation: true
    });
    assert.ok(exist.includes('push_token=%70%75%73%68%2D%74%6F%6B%65%6E%2D%31'));
    assert.ok(exist.includes('offline_ab=%7B%7D'));
});

test('registration request flow handles code, canonical number and verification', async () => {
    const store = createNativeStore('5596976042705', {
        name: 'Test',
        device: 'iphone18promax',
        env: {}
    });
    const calls = [];
    const transport = async ({ path: endpoint, body, headers, query }) => {
        calls.push({ endpoint, body, headers, query });
        if (endpoint === '/exist') return { status: 'fail', reason: 'incorrect' };
        if (endpoint === '/code') return { status: 'ok' };
        if (endpoint === '/register') return { status: 'ok', login: '559676042705' };
        return { status: 'fail' };
    };
    const exist = await checkIfRegistered(store, { version: '2.26.49.75', skipPush: true, skipAttestation: true, transport });
    assert.equal(exist.reason, 'incorrect');
    const codeResult = await requestSmsCode(store, 'sms', {
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport
    });
    assert.equal(codeResult.status, 'ok');
    assert.equal(store.codePending, true);
    assert.equal(store.codeMethod, 'sms');
    const registered = await verifyCode(store, '123-456', {
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport
    });
    assert.equal(registered.status, 'ok');
    assert.equal(store.registered, true);
    assert.equal(store.codePending, false);
    assert.equal(store.phoneNumber, '559676042705');
    assert.equal(registered.canonicalPhoneNumber, '559676042705');
    const registerCall = calls.find(c => c.endpoint === '/register');
    assert.ok(registerCall.body.startsWith('ENC='));
    assert.ok(registerCall.headers['User-Agent'].includes('iOS'));
    const registerPlain = await buildPayload(store, '2.26.49.75', true, [
        'code', '123456',
        'entered', '1',
        'ios_id', 'abc'
    ], '/register', { skipPush: true, skipAttestation: true });
    assert.ok(registerPlain.includes('code=123456'));
});

test('captcha and two-step handlers work through mock transport', async () => {
    const store = createNativeStore('6281234567890', { device: 'iphone18promax', env: {} });
    let challengeCalls = 0;
    let solved = null;
    const transport = async ({ path: endpoint }) => {
        if (endpoint === '/register') return { status: 'fail', image_blob: Buffer.from('img').toString('base64') };
        if (endpoint === '/challenge') {
            challengeCalls++;
            return { status: 'ok', login: '6281234567890' };
        }
        return { status: 'fail' };
    };
    const result = await verifyCode(store, '111111', {
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport,
        solveCaptcha: async ({ image }) => {
            assert.ok(Buffer.isBuffer(image));
            solved = '987654';
            return '987654';
        }
    });
    assert.equal(result.status, 'ok');
    assert.equal(challengeCalls, 1);
    assert.equal(solved, '987654');
    assert.equal(store.registered, true);

    const store2 = createNativeStore('6281234567890', { device: 'iphone18promax', env: {} });
    let securityCalls = 0;
    let pin = null;
    const transport2 = async ({ path: endpoint }) => {
        if (endpoint === '/register') return { status: 'fail', reason: '2fa_required' };
        if (endpoint === '/security') {
            securityCalls++;
            return { status: 'ok' };
        }
        return { status: 'fail' };
    };
    await verifyCode(store2, '111111', {
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport: transport2,
        twoFactorPin: async () => {
            pin = '654321';
            return '654321';
        }
    });
    assert.equal(securityCalls, 1);
    assert.equal(pin, '654321');
    assert.equal(store2.registered, true);
});

test('Android payload ordering, token and ENC body match native shapes', async () => {
    const material = fakeApkMaterial();
    const store = createNativeStore('6281234567890', {
        device: 'samsung-s26-ultra',
        env: {},
        apkMaterial: material
    });
    const token = computeRegistrationToken(store, '2.27.2.2', '81234567890');
    assert.equal(token, computeToken(material, '81234567890'));
    const { cc } = parsePhone(store.phoneNumber);
    const meta = getCountryMeta(cc, store);
    const extra = getRequestVerificationCodeParameters(store, 'sms', meta, store.device, 1);
    const form = await buildPayload(store, '2.27.2.2', true, extra, '/code', {
        skipPush: true,
        skipAttestation: true
    });
    assert.ok(form.startsWith('method=sms&backup_token='));
    const pairs = form.split('&').map(p => p.split('=')[0]);
    assert.equal(pairs[0], 'method');
    for (const key of ['sim_mnc', 'id', 'mnc', 'lg', 'rc', 'pid', 'mcc', 'aid', 'client_metrics', 'fdid', 'lc']) {
        assert.ok(pairs.includes(key), `missing ${key}`);
    }
    const ordered = reorderRegistrationPairs(['extra', 'x', 'fdid', 'f', 'method', 'sms'], '/code', store.device);
    assert.deepEqual(ordered.slice(0, 4), ['method', 'sms', 'fdid', 'f']);
    assert.deepEqual(ordered.slice(4), ['extra', 'x']);
    assert.equal(buildEncBody('abc=', store.device), 'ENC=abc');
    assert.equal(buildEncBody('abc=', { os: 'ios' }), 'ENC=abc%3D');
    const enc = encryptPayload('hello');
    assert.match(enc, /^[A-Za-z0-9_-]+={0,2}$/);
    const install = getInstallIdentity(store, store.device, 'com.whatsapp');
    assert.match(install.sourceDir, /base\.apk$/);
    assert.ok(install.did.includes('.'));
    const form2 = buildEncBody('x=', store.device, 'H');
    assert.equal(form2, 'ENC=x&H=H');
});

test('Android registration uses mirror query and software attestation fields', async () => {
    const material = fakeApkMaterial();
    const store = createNativeStore('6281234567890', {
        device: 'samsung-s26-ultra',
        env: {},
        apkMaterial: material
    });
    let request = null;
    const transport = async ({ path: endpoint, body, query, headers }) => {
        request = { endpoint, body, query, headers };
        return { status: 'ok' };
    };
    const result = await sendRequest(store, '/code', '2.27.2.2', true, [
        'method', 'sms'
    ], {
        skipPush: true,
        transport
    });
    assert.equal(result.status, 'ok');
    assert.equal(request.endpoint, '/code');
    assert.ok(request.body.startsWith('ENC='));
    assert.ok(request.query.startsWith('method=sms&'));
    assert.ok(request.query.includes('cc=62'));
    assert.ok(request.query.includes('in=81234567890'));
    assert.ok(request.headers['User-Agent'].includes('WhatsApp/2.27.2.2 Android/17 Device/samsung-SM-S948B'));
    assert.ok(request.headers.request_token);
    const fields = [];
    const result2 = await sendRequest(store, '/code', '2.27.2.2', true, ['method', 'sms'], {
        skipPush: true,
        transport,
        attestationFields: async () => ['_gg', 'gg', '_ga', 'ga', '_gi', 'gi', '_gs', 'gs', '_gp', 'gp', '_ge', 'ge', '_gg', 'gg']
    });
    assert.equal(result2.status, 'ok');
    assert.ok(request.query.includes('_ga=ga'));
    assert.ok(request.query.includes('_gs=gs'));
});

test('checkNumberStatus classifies registered and unregistered numbers', async () => {
    const registered = await checkNumberStatus('6281234567890', {
        device: 'iphone18promax',
        env: {},
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport: async ({ path: endpoint }) => {
            if (endpoint === '/exist') return { status: 'ok' };
            return { status: 'fail' };
        }
    });
    assert.equal(registered.status, 'registered');
    let codeCalls = 0;
    const newNumber = await checkNumberStatus('6281234567890', {
        device: 'iphone18promax',
        env: {},
        version: '2.26.49.75',
        skipPush: true,
        skipAttestation: true,
        transport: async ({ path: endpoint }) => {
            if (endpoint === '/exist') return { status: 'fail', reason: 'incorrect' };
            if (endpoint === '/code') {
                codeCalls++;
                return codeCalls === 1 ? { status: 'fail', reason: 'not_found' } : { status: 'sent' };
            }
            return { status: 'fail' };
        }
    });
    assert.equal(newNumber.status, 'not_registered');
});

test('Android APK helpers read zip entries and validate material', () => {
    const zip = zipSync({
        'AndroidManifest.xml': strToU8('not-binary'),
        'classes.dex': strToU8('dex')
    });
    const entries = readZipDirectory(Buffer.from(zip));
    assert.ok(entries.has('classes.dex'));
    assert.equal(permissionsHash(['b', 'a']), permissionsHash(['a', 'b']));
    assert.equal(permissionsHash(['android.permission.BLUETOOTH', 'android.permission.BLUETOOTH_CONNECT']),
        permissionsHash(['android.permission.BLUETOOTH_CONNECT']));
    assert.throws(() => extractMaterial(Buffer.from(zip), []), /about_logo/);
    const material = fakeApkMaterial();
    const json = materialToJson(material);
    assert.equal(typeof json.secretKey, 'string');
    assert.deepEqual(parseManifest(Buffer.alloc(0)), { packageName: null, versionName: null, versionCode: null, permissions: [] });
});

test('iOS version lookup parses App Store response and falls back', async () => {
    clearVersionCache();
    const version = await fetchIosVersion(false, {
        fetchImpl: async () => ({ json: async () => ({ results: [{ version: '2.26.50.1' }] }) })
    });
    assert.equal(version, '2.26.50.1');
    clearVersionCache();
    const fallback = await fetchIosVersion(false, {
        fetchImpl: async () => {
            throw new Error('offline');
        }
    });
    assert.match(fallback, /^2\./);
});

test('native store serialization and auth creds mapping preserve keys', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'elaina-native-'));
    try {
        const store = createNativeStore('6281234567890', { name: 'Elaina', device: 'iphone18promax', env: {} });
        store.registered = true;
        const file = path.join(dir, 'store.json');
        await saveNativeStore(file, store);
        const loaded = await loadNativeStore(file);
        assert.equal(loaded.phoneNumber, store.phoneNumber);
        assert.deepEqual(loaded.noiseKeyPair.public, store.noiseKeyPair.public);
        assert.deepEqual(loaded.deviceId, store.deviceId);
        const creds = nativeStoreToAuthCreds(loaded);
        assert.equal(creds.registered, true);
        assert.equal(creds.me.id, '6281234567890@s.whatsapp.net');
        assert.equal(creds.additionalData.fdid, store.fdid);
        assert.equal(creds.signedPreKey.keyId, store.signedPreKey.id);
        assert.equal(creds.additionalData.device.model, 'iPhone 18 Pro Max');
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
});

test('registration encoding helpers keep native field order', () => {
    assert.equal(buildForm(['a', '1', 'b', null], ['c', '2']), 'a=1&c=2');
    assert.ok(CODE_PARAM_ORDER[0] === 'method');
});

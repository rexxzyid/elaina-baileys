import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Browsers } from '../src/Socket/browser.js';
import { generateLoginNode, generateRegistrationNode } from '../src/protocol/validate-connection.js';
import { proto } from '../WAProto/index.js';

const version = [2, 3000, 0];

const registrationKeys = {
    registrationId: 1,
    signedPreKey: {
        keyId: 1,
        keyPair: { public: Buffer.alloc(32, 1) },
        signature: Buffer.alloc(64, 1)
    },
    signedIdentityKey: { public: Buffer.alloc(32, 2) }
};

const loginPayload = browser =>
    generateLoginNode('6281234567890@s.whatsapp.net', { version, countryCode: 'ID', browser, syncFullHistory: false });

const registrationPayload = browser => {
    const node = generateRegistrationNode(registrationKeys, { version, countryCode: 'ID', browser, syncFullHistory: false });
    return { node, deviceProps: proto.DeviceProps.decode(node.devicePairingData.deviceProps) };
};

test('Browsers.android sends an Android login payload', () => {
    const payload = loginPayload(Browsers.android('Chrome'));
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID);
    assert.ok(!payload.webInfo);
});

test('Browsers.android sends an Android registration payload', () => {
    const { node, deviceProps } = registrationPayload(Browsers.android('Chrome'));
    assert.equal(node.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID);
    assert.ok(!node.webInfo);
    assert.equal(deviceProps.platformType, proto.DeviceProps.PlatformType.ANDROID_PHONE);
});

test('an explicit Android tuple is detected on either position', () => {
    for (const browser of [['Android', 'Chrome', '14.0.0'], ['13', 'Android', '']]) {
        const payload = loginPayload(browser);
        assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID);
        assert.ok(!payload.webInfo);
    }
});

test('desktop browsers keep the web payload', () => {
    for (const browser of [Browsers.macOS('Chrome'), Browsers.windows('Chrome'), Browsers.ubuntu('Chrome')]) {
        const payload = loginPayload(browser);
        assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB);
        assert.ok(payload.webInfo);
    }
});

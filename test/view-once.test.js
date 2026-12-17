import test from 'node:test';
import assert from 'node:assert/strict';
import { viewOnceInfo } from '../src/messages/view-once.js';
import { generateLoginNode, generateRegistrationNode } from '../src/protocol/validate-connection.js';
import { getCompanionPlatformId } from '../src/auth/companion-reg.js';
import { proto } from '../WAProto/index.js';
const baseConfig = {
    version: [2, 3000, 1058698095],
    browser: ['Ubuntu', 'Chrome', '22.04.4'],
    countryCode: 'US',
    syncFullHistory: false
};
test('viewOnceInfo membuka wrapper viewOnceMessageV2', () => {
    const info = viewOnceInfo({ viewOnceMessageV2: { message: { imageMessage: { mediaKey: Buffer.from([1]), directPath: '/v/x', viewOnce: true } } } });
    assert.equal(info.type, 'imageMessage');
    assert.equal(info.hasMedia, true);
});
test('spoofAndroid mengubah payload login tanpa mengubah tuple browser', () => {
    const config = { ...baseConfig, viewOnce: { spoofAndroid: true } };
    const payload = generateLoginNode('6281234567890:1@s.whatsapp.net', config);
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID);
    assert.equal(payload.webInfo ?? undefined, undefined);
    assert.deepEqual(config.browser, ['Ubuntu', 'Chrome', '22.04.4']);
});
test('spoofAndroid mengubah registration dan DeviceProps', () => {
    const config = { ...baseConfig, viewOnce: { spoofAndroid: true } };
    const payload = generateRegistrationNode({
        registrationId: Buffer.alloc(4),
        signedPreKey: { keyId: 1, keyPair: { public: Buffer.alloc(32) }, signature: Buffer.alloc(64) },
        signedIdentityKey: { public: Buffer.alloc(32) }
    }, config);
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.ANDROID);
    assert.equal(payload.userAgent.device, 'Android');
    assert.equal(payload.webInfo ?? undefined, undefined);
    const props = proto.DeviceProps.decode(payload.devicePairingData.deviceProps);
    assert.equal(props.os, 'Android');
    assert.equal(props.platformType, proto.DeviceProps.PlatformType.ANDROID_PHONE);
});
test('tanpa spoofAndroid registration tetap web', () => {
    const payload = generateRegistrationNode({
        registrationId: Buffer.alloc(4),
        signedPreKey: { keyId: 1, keyPair: { public: Buffer.alloc(32) }, signature: Buffer.alloc(64) },
        signedIdentityKey: { public: Buffer.alloc(32) }
    }, { ...baseConfig, viewOnce: { spoofAndroid: false } });
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB);
    const props = proto.DeviceProps.decode(payload.devicePairingData.deviceProps);
    assert.equal(props.os, 'Ubuntu');
    assert.equal(props.platformType, proto.DeviceProps.PlatformType.CHROME);
});
test('spoofAndroid memakai companion platform Android', () => {
    assert.equal(getCompanionPlatformId(['Ubuntu', 'Chrome', '22.04.4'], true), 'e');
    assert.equal(getCompanionPlatformId(['Ubuntu', 'Chrome', '22.04.4'], false), '1');
});
test('tanpa spoofAndroid payload login tetap web', () => {
    const payload = generateLoginNode('6281234567890:1@s.whatsapp.net', { ...baseConfig, viewOnce: { spoofAndroid: false } });
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB);
    assert.ok(payload.webInfo);
});

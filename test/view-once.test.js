import test from 'node:test';
import assert from 'node:assert/strict';
import { viewOnceInfo } from '../src/messages/view-once.js';
import { generateLoginNode, generateRegistrationNode } from '../src/protocol/validate-connection.js';
import { getCompanionPlatformId, getPairingCodePlatform, buildPairingQRData } from '../src/auth/companion-reg.js';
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
    assert.deepEqual({
        primary: payload.userAgent.appVersion.primary,
        secondary: payload.userAgent.appVersion.secondary,
        tertiary: payload.userAgent.appVersion.tertiary,
        quaternary: payload.userAgent.appVersion.quaternary
    }, { primary: 2, secondary: 27, tertiary: 1, quaternary: 12 });
    assert.equal(payload.userAgent.releaseChannel, proto.ClientPayload.UserAgent.ReleaseChannel.BETA);
    assert.equal(payload.userAgent.manufacturer, 'Google');
    assert.equal(payload.userAgent.device, 'Pixel 6');
    assert.equal(payload.userAgent.deviceBoard, 'oriole');
    assert.equal(payload.userAgent.deviceModelType, 'Pixel 6');
    assert.equal(payload.userAgent.deviceType, proto.ClientPayload.UserAgent.DeviceType.PHONE);
    assert.equal(payload.userAgent.osVersion, '13');
    assert.equal(payload.userAgent.osBuildNumber, 'TQ3A.230805.001');
    assert.equal(payload.userAgent.phoneId, '5f3c3b0e-6f4e-4c4a-9b8c-1d2e3f4a5b6c');
    assert.equal(payload.userAgent.deviceExpId, 'mntsXU4/SiuMHQ6fintsXQ==');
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
    assert.equal(payload.userAgent.device, 'Pixel 6');
    assert.equal(payload.webInfo ?? undefined, undefined);
    assert.equal(payload.devicePairingData.buildHash.toString('hex'), '7bcce8804760817e4c3e568942bdc8dd');
    const props = proto.DeviceProps.decode(payload.devicePairingData.deviceProps);
    assert.equal(props.os, '13');
    assert.equal(props.platformType, proto.DeviceProps.PlatformType.ANDROID_PHONE);
    assert.deepEqual({
        primary: props.version.primary,
        secondary: props.version.secondary,
        tertiary: props.version.tertiary,
        quaternary: props.version.quaternary
    }, { primary: 2, secondary: 27, tertiary: 1, quaternary: 12 });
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
    const browser = ['Ubuntu', 'Chrome', '22.04.4'];
    assert.equal(getCompanionPlatformId(browser, true), 'e');
    assert.equal(getCompanionPlatformId(browser, false), '1');
    assert.deepEqual(getPairingCodePlatform(browser, true), { id: 'e', display: 'Android (13)' });
    assert.deepEqual(getPairingCodePlatform(browser, false), { id: '1', display: 'Chrome (Ubuntu)' });
    assert.ok(buildPairingQRData('ref', 'noise', 'identity', 'adv', browser, true).endsWith(',e'));
    assert.ok(buildPairingQRData('ref', 'noise', 'identity', 'adv', browser, false).endsWith(',1'));
});
test('tanpa spoofAndroid payload login tetap web', () => {
    const payload = generateLoginNode('6281234567890:1@s.whatsapp.net', { ...baseConfig, viewOnce: { spoofAndroid: false } });
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB);
    assert.ok(payload.webInfo);
});

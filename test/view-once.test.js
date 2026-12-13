import test from 'node:test';
import assert from 'node:assert/strict';
import { viewOnceInfo } from '../src/messages/view-once.js';
import { generateLoginNode, generateRegistrationNode } from '../src/protocol/validate-connection.js';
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
test('tanpa spoofAndroid payload login tetap web', () => {
    const payload = generateLoginNode('6281234567890:1@s.whatsapp.net', { ...baseConfig, viewOnce: { spoofAndroid: false } });
    assert.equal(payload.userAgent.platform, proto.ClientPayload.UserAgent.Platform.WEB);
    assert.ok(payload.webInfo);
});

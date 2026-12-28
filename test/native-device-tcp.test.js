import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';
import { proto } from '../WAProto/index.js';
import {
    ANDROID_VERSION_FALLBACK,
    IOS_VERSION_FALLBACK,
    getDeviceProfile,
    resolveDeviceProfile,
    resetAutoDevice,
    withFirmware,
    yearClassFromRam,
    memClassFromRam,
    platformForOs,
    PLATFORM
} from '../src/native/device-profiles.js';
import {
    NOISE_MOBILE_HEADER,
    buildMobileClientPayload,
    buildMobileUserAgent,
    decodeHandshakeMessage,
    encodeHandshakeClientFinish,
    encodeHandshakeClientHello,
    parseAppVersion
} from '../src/protocol/mobile-handshake.js';
import { TcpClient } from '../src/Socket/Client/tcp.js';

test('device profiles default and env overrides resolve expected handsets', () => {
    resetAutoDevice();
    const ios = getDeviceProfile({});
    assert.equal(ios.os, 'ios');
    assert.equal(ios.model, 'iPhone 18 Pro Max');
    assert.equal(ios.platform, PLATFORM.IOS);
    const android = getDeviceProfile({ WA_OS: 'android' });
    assert.equal(android.os, 'android');
    assert.equal(android.model, 'Samsung Galaxy A16 5G');
    assert.equal(android.codename, 'a16x');
    assert.equal(android.platform, PLATFORM.ANDROID);
    const named = resolveDeviceProfile('samsung_s26_ultra', {});
    assert.equal(named.model, 'Samsung Galaxy S26 Ultra');
    assert.equal(named.modelId, 'SM-S948B');
    const business = resolveDeviceProfile('samsung_s26_ultra', { WA_BUSINESS: '1' });
    assert.equal(business.business, true);
    assert.equal(business.platform, PLATFORM.ANDROID_BUSINESS);
    const custom = getDeviceProfile({
        WA_OS: 'android',
        WA_DEVICE: 'custom',
        WA_DEVICE_MODEL: 'Samsung Galaxy S25+',
        WA_DEVICE_MODEL_ID: 'SM-S936B',
        WA_DEVICE_RAM: '11.55'
    });
    assert.equal(custom.model, 'Samsung Galaxy S25+');
    assert.equal(custom.ram, '11.55');
    assert.throws(() => resolveDeviceProfile('nope-nope', {}), /unknown device/);
    assert.throws(() => resolveDeviceProfile({ os: 'android', model: 'x' }, {}), /missing/);
});

test('device firmware and RAM classes are deterministic shapes', () => {
    const device = withFirmware({
        os: 'android',
        modelId: 'SM-S948B',
        osVersion: '16',
        firstApiLevel: 36,
        osBuildNumber: 'CP2A.260605.016'
    });
    assert.match(device.osBuildIncremental, /^S948BXXU\d[A-Z][A-Z][A-F]\d$/);
    assert.equal(yearClassFromRam('11.55'), 2016);
    assert.equal(memClassFromRam('5.62'), 256);
    assert.equal(yearClassFromRam('1'), 2012);
    assert.equal(memClassFromRam('0.5'), 48);
    assert.equal(platformForOs('ios', true), PLATFORM.IOS_BUSINESS);
});

test('mobile ClientPayload carries native fields and user agent', () => {
    const device = resolveDeviceProfile('samsung_s26_ultra', {});
    const payload = buildMobileClientPayload({
        phoneNumber: '628123456789',
        device,
        version: '2.26.49.78',
        meta: { mcc: '510', mnc: '01', lg: 'id', lc: 'ID' },
        pushName: 'Elaina  Test',
        connectionLc: 3,
        deviceId: Buffer.alloc(16, 7),
        phoneId: 'fdid-1',
        sessionId: 1234
    });
    const obj = proto.ClientPayload.toObject(payload);
    assert.equal(Number(obj.username), 628123456789);
    assert.equal(obj.passive, false);
    assert.equal(obj.pushName, 'Elaina Test');
    assert.equal(obj.lc, 3);
    assert.equal(obj.sessionId, 1234);
    assert.equal(obj.userAgent.platform, 0);
    assert.equal(obj.userAgent.appVersion.primary, 2);
    assert.equal(obj.userAgent.appVersion.tertiary, 49);
    assert.equal(obj.userAgent.appVersion.quaternary, 78);
    assert.equal(obj.userAgent.mcc, '510');
    assert.equal(obj.userAgent.localeCountryIso31661Alpha2, 'ID');
    assert.equal(obj.userAgent.deviceModelType, 'SM-S948B');
    assert.ok(obj.userAgent.deviceExpId);
    assert.equal(obj.paaLink, false);
    assert.equal(obj.connectionSequenceInfo, 5);
    const ua = buildMobileUserAgent({ device, version: '2.26.1.2', meta: { mcc: '1', mnc: '2', lg: 'en', lc: 'US' } });
    assert.equal(ua.device, device.codename);
    assert.deepEqual(parseAppVersion('2.26.9.1'), { primary: 2, secondary: 26, tertiary: 9, quaternary: 1 });
});

test('mobile handshake helpers round-trip protobuf handshake messages', () => {
    const ephemeral = Buffer.alloc(32, 1);
    const hello = encodeHandshakeClientHello(ephemeral);
    const decodedHello = proto.HandshakeMessage.decode(hello);
    assert.deepEqual(Buffer.from(decodedHello.clientHello.ephemeral), ephemeral);
    const finish = encodeHandshakeClientFinish(Buffer.from([1, 2]), Buffer.from([3, 4]));
    assert.ok(finish.length > 4);
    const serverHello = proto.HandshakeMessage.encode(proto.HandshakeMessage.fromObject({
        serverHello: { ephemeral: Buffer.alloc(32, 2), static: Buffer.alloc(48, 3), payload: Buffer.alloc(64, 4) }
    })).finish();
    const decoded = decodeHandshakeMessage(serverHello);
    assert.equal(decoded.serverHello.ephemeral.length, 32);
    assert.equal(decoded.serverHello.payload.length, 64);
    assert.deepEqual([...NOISE_MOBILE_HEADER], [87, 65, 5, 3]);
    assert.equal(ANDROID_VERSION_FALLBACK.length > 0 && IOS_VERSION_FALLBACK.length > 0, true);
});

test('TcpClient connects, emits data and closes cleanly', async () => {
    const server = net.createServer(socket => {
        socket.once('data', data => {
            socket.write(Buffer.concat([Buffer.from('echo:'), data]));
        });
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    const client = new TcpClient(`tcp://127.0.0.1:${port}`, { connectTimeoutMs: 2000 });
    const opened = new Promise(resolve => client.once('open', resolve));
    const message = new Promise(resolve => client.once('message', resolve));
    client.connect();
    await opened;
    assert.equal(client.isOpen, true);
    assert.equal(client.send(Buffer.from('hi')), true);
    const echoed = await message;
    assert.equal(echoed.toString(), 'echo:hi');
    const closed = new Promise(resolve => client.once('close', resolve));
    await client.close();
    await closed;
    assert.equal(client.isClosed, true);
    assert.equal(client.send(Buffer.from('again')), false);
    await new Promise(resolve => server.close(resolve));
});

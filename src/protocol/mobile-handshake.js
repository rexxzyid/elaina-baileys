/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { randomBytes } from 'crypto';
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { memClassFromRam, yearClassFromRam } from '../native/device-profiles.js';

export const NOISE_MOBILE_HEADER = Buffer.from([87, 65, 5, 3]);
const DEFAULT_META = { mcc: '310', mnc: '410', lg: 'en', lc: 'US' };

export const parseAppVersion = (version) => {
    const parts = String(version || '').split('.').map(v => parseInt(v, 10)).filter(Number.isFinite);
    return {
        primary: parts[0] ?? 2,
        secondary: parts[1] ?? 0,
        tertiary: parts[2] ?? 0,
        quaternary: parts[3] ?? 0
    };
};

export const encodeBase64UrlCompact = (value) => {
    if (!value) {
        return undefined;
    }
    return Buffer.from(value).toString('base64url').toLowerCase();
};

export const buildMobileUserAgent = ({
    device,
    version,
    meta,
    deviceId,
    phoneId,
    codename
}) => {
    const android = device?.os === 'android';
    const carrier = meta || DEFAULT_META;
    const build = android && device?.osBuildIncremental
        ? `${device.osBuildNumber}.${device.osBuildIncremental}`
        : device?.osBuildNumber || '';
    return {
        platform: device?.platform,
        appVersion: parseAppVersion(version),
        mcc: String(carrier.mcc ?? DEFAULT_META.mcc),
        mnc: String(carrier.mnc ?? DEFAULT_META.mnc),
        osVersion: device?.osVersion,
        manufacturer: device?.manufacturer,
        device: android ? (codename || device?.codename || device?.model) : device?.model,
        osBuildNumber: build,
        phoneId: phoneId || (android ? String(phoneId || '').toUpperCase() : device?.modelId),
        releaseChannel: 0,
        localeLanguageIso6391: carrier.lg || DEFAULT_META.lg,
        localeCountryIso31661Alpha2: carrier.lc || DEFAULT_META.lc,
        deviceBoard: device?.board || undefined,
        deviceExpId: encodeBase64UrlCompact(deviceId),
        deviceType: proto.ClientPayload.UserAgent.DeviceType.PHONE,
        deviceModelType: device?.modelId
    };
};

export const buildMobileClientPayload = ({
    phoneNumber,
    device,
    version,
    meta,
    pushName,
    registered = true,
    reconnect = false,
    connectionLc = 0,
    connectAttemptCount = 0,
    deviceId,
    phoneId,
    codename,
    sessionId,
    androidUnknownReason = true
}) => {
    const digits = String(phoneNumber ?? '').replace(/\D/g, '');
    if (!digits.length) {
        throw new Boom('phoneNumber is required for a mobile ClientPayload', { statusCode: 400 });
    }
    const android = device?.os === 'android';
    const resolvedSessionId = Number.isFinite(sessionId)
        ? sessionId
        : randomBytes(4).readUInt32BE(0) & 0x7fffffff;
    const payload = {
        username: Number(digits),
        passive: false,
        shortConnect: !!reconnect,
        connectType: proto.ClientPayload.ConnectType.WIFI_UNKNOWN,
        connectReason: android && androidUnknownReason
            ? proto.ClientPayload.ConnectReason.UNKNOWN
            : proto.ClientPayload.ConnectReason.USER_ACTIVATED,
        connectAttemptCount,
        device: 0,
        oc: false,
        sessionId: resolvedSessionId,
        lc: connectionLc,
        yearClass: yearClassFromRam(device?.ram),
        memClass: memClassFromRam(device?.ram),
        dnsSource: { dnsMethod: 0, appCached: false },
        trafficAnonymization: proto.ClientPayload.TrafficAnonymization.OFF,
        connectionSequenceInfo: 5,
        paaLink: false,
        userAgent: buildMobileUserAgent({ device, version, meta, deviceId, phoneId, codename })
    };
    if (registered && pushName && pushName !== 'User') {
        payload.pushName = String(pushName).replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 25);
    }
    return proto.ClientPayload.fromObject(payload);
};

export const encodeHandshakeClientHello = (ephemeral) => proto.HandshakeMessage.encode(proto.HandshakeMessage.fromObject({
    clientHello: { ephemeral }
})).finish();

export const encodeHandshakeClientFinish = (staticEnc, payloadEnc) => proto.HandshakeMessage.encode(proto.HandshakeMessage.fromObject({
    clientFinish: { static: staticEnc, payload: payloadEnc }
})).finish();

export const decodeHandshakeMessage = (buffer) => {
    const message = proto.HandshakeMessage.decode(buffer);
    if (message.serverHello) {
        return {
            serverHello: {
                ephemeral: message.serverHello.ephemeral,
                static: message.serverHello.static,
                payload: message.serverHello.payload
            },
            handshake: message
        };
    }
    if (message.clientHello || message.clientFinish) {
        return { handshake: message };
    }
    throw new Boom('unexpected handshake message', { statusCode: 400 });
};

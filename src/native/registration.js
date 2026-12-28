/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { createCipheriv, createHash, randomBytes, randomInt, randomUUID } from 'crypto';
import fs from 'fs';
import https from 'https';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import zlib from 'zlib';
import { Curve } from '../crypto/index.js';
import { BufferJSON } from '../internal/generics.js';
import { parsePhone, getCountryMeta, OPERATOR_NAMES } from './country-meta.js';
import * as AndroidApk from './android-apk.js';
import {
    ANDROID_VERSION_FALLBACK,
    IOS_VERSION_FALLBACK,
    IOS_STATIC_TOKEN,
    IOS_BUSINESS_STATIC_TOKEN,
    IOS_BUNDLE_ID,
    IOS_BUSINESS_BUNDLE_ID,
    IOS_USER_AGENT,
    WHATSAPP_PACKAGE,
    WHATSAPP_BUSINESS_PACKAGE,
    resolveDeviceProfile,
    withFirmware,
    firstApiLevelFor
} from './device-profiles.js';
import { attestationFields as defaultAttestationFields, attestBody as defaultAttestBody, EMPTY_BODY } from './attestation.js';
import { getPushToken as defaultGetPushToken } from './push.js';

/* Native registration flow adapted from whalibmob (MIT, Kunboruto20). */
export const REGISTRATION_ENDPOINT = 'https://v.whatsapp.net/v2';
export const REGISTRATION_PUBLIC_KEY = Buffer.from('8e8c0f74c3ebc5d7a6865c6c3c843856b06121cce8ea774d22fb6f122512302d', 'hex');
const SIGNAL_KEY_TYPE = 5;
const RELEASE_CHANNEL = 0;
const MAX_CODE_REQUEST_ATTEMPTS = 5;
const VERSION_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const versionCache = new Map();
const gunzip = promisify(zlib.gunzip);

export const CODE_PARAM_ORDER = [
    'method', 'backup_token', '_gs', 'sim_mnc', 'id', 'mnc', '_gg',
    'network_radio_type', 'lg', 'rc', 'pid', '_ge', 'cellular_strength', 'gpia',
    'hasinrc', 'aid', 'mcc', '_gp', 'hasav', 'device_ram', 'db', 'sim_type',
    'prefer_sms_over_flash', 'access_session_id', 'sim_mcc', 'roaming_type',
    'mistyped', 'airplane_mode_type', 'e_ident', 'e_skey_sig', 'entrypoint',
    'token', 'in', 'expid', 'simnum', 'cc', 'education_screen_displayed',
    'e_skey_val', 'authkey', 'e_keytype', 'e_regid', 'client_metrics', '_gi',
    'e_skey_id', 'first_api_level', 'feo2_query_status', 'reason', 'fdid',
    'recaptcha', '_ga', 'lc'
];
export const REGISTER_PARAM_ORDER = [
    'code', 'backup_token', 'sim_mnc', '_gs', 'id', 'device_ram', 'db', '_gg',
    'sim_operator_name', 'passkey_login_status', 'lg', 'rc', 'network_radio_type',
    'pid', '_ge', 'cellular_strength', 'gpia', 'hasinrc', 'aid',
    'network_operator_name', 'mcc', '_gp', 'mnc', 'entered', 'access_session_id',
    'sim_mcc', 'roaming_type', 'mistyped', 'airplane_mode_type', 'has_play_store',
    'sim_type', 'e_ident', 'e_skey_sig', 'entrypoint', 'in', 'expid', 'simnum',
    'cc', 'e_skey_val', 'authkey', 'e_keytype', 'e_regid', '_gi', 'client_metrics',
    'e_skey_id', 'first_api_level', 'fdid', 'recaptcha', '_ga', 'lc'
];
export const EXIST_PARAM_ORDER = [
    'backup_token', '_gs', 'sim_mnc', 'id', 'mnc', '_gg', 'sim_operator_name',
    'network_radio_type', 'lg', 'rc', 'pid', '_ge', 'cellular_strength', 'gpia',
    'hasinrc', 'aid', 'network_operator_name', 'mcc', '_gp', 'device_ram', 'db',
    'access_session_id', 'sim_mcc', 'roaming_type', 'airplane_mode_type',
    'e_ident', 'e_skey_sig', 'in', 'expid', 'cc', 'e_skey_val', 'authkey',
    'e_keytype', 'e_regid', 'client_metrics', '_gi', 'e_skey_id',
    'feo2_query_status', 'fdid', 'recaptcha', '_ga', 'lc', 'sim_state',
    'read_phone_permission_granted'
];

const EU_REGION_CCS = new Set([
    '262', '30', '31', '32', '33', '34', '351', '352', '353', '354', '356', '357',
    '358', '359', '36', '370', '371', '372', '376', '377', '378', '379', '385',
    '386', '39', '40', '41', '420', '421', '423', '43', '44', '45', '46', '47',
    '48', '49', '590', '594', '596'
]);
const TOS_VERSION_CCS = new Set(['52', '55', '57', '62']);

export const normalizePushName = (name) => {
    if (name === null || name === undefined) return null;
    const clean = String(name).replace(/[\r\n\t]+/g, ' ').trim().replace(/\s{2,}/g, ' ');
    if (!clean || clean === 'User') return null;
    return clean.length > 25 ? clean.slice(0, 25).trim() : clean;
};

const newRegistrationIdFor = (android) => android
    ? randomInt(1, 2147483647)
    : (randomBytes(2).readUInt16BE(0) & 0x3fff) + 1;

const newExpid = (android) => {
    if (!android) {
        return randomBytes(16);
    }
    const androidId = randomBytes(8).toString('hex');
    const id = createHash('md5').update(androidId, 'utf8').digest();
    id[6] = (id[6] & 0x0f) | 0x30;
    id[8] = (id[8] & 0x3f) | 0x80;
    return id;
};

export const createNativeStore = (phoneNumber, opts = {}) => {
    const digits = String(phoneNumber ?? '').replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 15) {
        throw new Boom('phoneNumber must be international digits without +', { statusCode: 400 });
    }
    const device = withFirmware(resolveDeviceProfile(opts.device, opts.env || process.env));
    const android = device.os === 'android';
    const noiseKeyPair = Curve.generateKeyPair();
    const identityKeyPair = Curve.generateKeyPair();
    const signedPreKeyPair = Curve.generateKeyPair();
    const signedPreKeyId = (randomBytes(3).readUIntBE(0, 3) & 0xffffff) || 1;
    const signature = Curve.sign(identityKeyPair.private, Buffer.concat([Buffer.from([SIGNAL_KEY_TYPE]), signedPreKeyPair.public]));
    return {
        phoneNumber: digits,
        phoneKey: digits,
        name: normalizePushName(opts.name) || 'User',
        pushedName: opts.name ? normalizePushName(opts.name) : null,
        pendingPushName: normalizePushName(opts.name),
        serverPushName: null,
        noiseKeyPair,
        identityKeyPair,
        signedPreKey: {
            id: signedPreKeyId,
            keyPair: signedPreKeyPair,
            signature
        },
        registrationId: opts.registrationId || newRegistrationIdFor(android),
        fdid: randomUUID(),
        deviceId: newExpid(android),
        identityId: randomBytes(android ? 20 : 16),
        advertisingId: randomUUID(),
        backupToken: randomBytes(20),
        registered: false,
        codePending: false,
        codeMethod: null,
        codeAttempts: 0,
        existAttempts: 0,
        connectionLc: 0,
        phonePermission: false,
        version: opts.version || (android ? ANDROID_VERSION_FALLBACK : IOS_VERSION_FALLBACK),
        device,
        business: !!device.business,
        simMcc: opts.simMcc ? String(opts.simMcc).trim() : null,
        simMnc: opts.simMnc ? String(opts.simMnc).trim() : null,
        simOperator: opts.simOperator ? String(opts.simOperator).trim() : null,
        advIdentity: null,
        advSecretKey: randomBytes(32).toString('base64'),
        apkMaterial: opts.apkMaterial || null,
        fcm: null,
        apns: null
    };
};

export const stripKeyPrefix = (buf) => {
    const value = Buffer.from(buf || []);
    return value.length === 33 && value[0] === SIGNAL_KEY_TYPE ? value.subarray(1) : value;
};

const signedPreKeyPublic = (store) => {
    const spk = store.signedPreKey;
    if (spk?.keyPair?.public) return stripKeyPrefix(spk.keyPair.public);
    return stripKeyPrefix(spk?.public);
};
const signedPreKeyIdOf = (store) => store.signedPreKey?.id ?? store.signedPreKey?.keyId;

export const intToBytes = (n, len) => {
    const buf = Buffer.alloc(len);
    let value = Number(n);
    for (let i = len - 1; i >= 0; i--) {
        buf[i] = value & 0xff;
        value = Math.floor(value / 256);
    }
    return buf;
};

export const percentEncode = (value) => {
    const buf = Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8');
    let out = '';
    for (const b of buf) {
        const ch = String.fromCharCode(b);
        out += /[A-Za-z0-9\-._~]/.test(ch) ? ch : '%' + b.toString(16).toUpperCase().padStart(2, '0');
    }
    return out;
};

export const toBase64Url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
export const toBase64UrlNoPad = (buf) => toBase64Url(buf).replace(/=+$/, '');

export const percentEncodeAllBytes = (str) => {
    let out = '';
    for (const b of Buffer.from(String(str), 'utf8')) {
        out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
    }
    return out;
};

const md5Hex = (str) => createHash('md5').update(String(str), 'utf8').digest('hex');

export const buildForm = (pairs, extraPairs) => {
    const parts = [];
    for (let i = 0; i < pairs.length; i += 2) {
        if (pairs[i + 1] != null) parts.push(`${pairs[i]}=${pairs[i + 1]}`);
    }
    if (extraPairs) {
        for (let i = 0; i < extraPairs.length; i += 2) {
            if (extraPairs[i + 1] != null) parts.push(`${extraPairs[i]}=${extraPairs[i + 1]}`);
        }
    }
    return parts.join('&');
};

export const reorderRegistrationPairs = (pairs, endpoint, device) => {
    const order = endpoint === '/code' ? CODE_PARAM_ORDER
        : endpoint === '/register' ? REGISTER_PARAM_ORDER
            : endpoint === '/exist' ? EXIST_PARAM_ORDER : null;
    if (!order || !device || device.os !== 'android') return pairs;
    const orderSet = new Set(order);
    const seen = new Map();
    const extras = [];
    for (let i = 0; i < pairs.length; i += 2) {
        const k = pairs[i];
        if (seen.has(k)) continue;
        seen.set(k, pairs[i + 1]);
        if (!orderSet.has(k)) extras.push(k);
    }
    const out = [];
    for (const k of order) if (seen.has(k)) out.push(k, seen.get(k));
    for (const k of extras) out.push(k, seen.get(k));
    return out;
};

const newAccessSessionId = (device) => device?.os !== 'android'
    ? randomUUID().toUpperCase()
    : toBase64UrlNoPad(Buffer.from(randomUUID().replace(/-/g, ''), 'hex'));

const getAccessSessionId = (store, device) => {
    if (!store._accessSessionId) store._accessSessionId = newAccessSessionId(device);
    return store._accessSessionId;
};

const pbVarint = (n) => {
    const out = [];
    let v = BigInt(n);
    while (v > 127n) {
        out.push(Number((v & 0x7fn) | 0x80n));
        v >>= 7n;
    }
    out.push(Number(v));
    return Buffer.from(out);
};
const pbLenField = (num, buf) => Buffer.concat([pbVarint((num << 3) | 2), pbVarint(buf.length), buf]);
const pbVarintField = (num, value) => Buffer.concat([pbVarint((num << 3) | 0), pbVarint(value)]);

const buildVerifiedNameCertificate = (store, device) => {
    if (!device?.business) return null;
    const serialBytes = randomBytes(8);
    serialBytes[0] &= 0x7f;
    const serial = serialBytes.readBigUInt64BE(0);
    const details = Buffer.concat([
        pbVarintField(1, serial),
        pbLenField(2, Buffer.from('smb:wa', 'utf8')),
        pbLenField(4, Buffer.alloc(0))
    ]);
    const signature = Curve.sign(store.identityKeyPair.private, details);
    const encoded = Buffer.concat([pbLenField(1, details), pbLenField(2, signature)]);
    return device.os === 'android' ? toBase64UrlNoPad(encoded) : toBase64Url(encoded);
};

export const materialFromStore = (store, options = {}) => {
    const candidates = [
        options.apkMaterial,
        store?.apkMaterial,
        store?.apkMaterialPath ? (() => {
            try {
                return JSON.parse(fs.readFileSync(store.apkMaterialPath, 'utf8'));
            }
            catch {
                return null;
            }
        })() : null,
        process.env.WA_ANDROID_APK_MATERIAL && fs.existsSync(process.env.WA_ANDROID_APK_MATERIAL)
            ? JSON.parse(fs.readFileSync(process.env.WA_ANDROID_APK_MATERIAL, 'utf8'))
            : null
    ];
    for (const candidate of candidates) {
        if (!candidate) continue;
        try {
            return Buffer.isBuffer(candidate?.secretKey) ? candidate : AndroidApk.materialFromJson(candidate);
        }
        catch {
            continue;
        }
    }
    return null;
};

export const ensureAndroidMaterial = async (store, options = {}) => {
    if (store.device?.os !== 'android') return null;
    const existing = materialFromStore(store, options);
    if (existing) {
        store.apkMaterial = existing;
        return existing;
    }
    if (options.autoDownloadApk || process.env.WA_APK_DOWNLOAD === '1') {
        const { downloadAndroidMaterial } = await import('./play-store.js');
        const material = await downloadAndroidMaterial({ fetch: options.fetchImpl, retryDelayMs: options.playRetryDelayMs });
        store.apkMaterial = material;
        return material;
    }
    throw new Boom(
        'Android registration needs APK token material. Run extractMaterial() on the WhatsApp APK ' +
        '(or set apkMaterial / WA_ANDROID_APK_MATERIAL, or pass autoDownloadApk: true).',
        { statusCode: 400 }
    );
};

export const computeRegistrationToken = (store, version, national, options = {}) => {
    const device = store.device;
    if (device?.os === 'android') {
        const material = materialFromStore(store, options);
        if (!material) {
            throw new Boom('Android registration token requires APK material', { statusCode: 400 });
        }
        return AndroidApk.computeToken(material, national);
    }
    const staticToken = options.staticToken || process.env.WA_STATIC_TOKEN ||
        (device?.business ? IOS_BUSINESS_STATIC_TOKEN : IOS_STATIC_TOKEN);
    return md5Hex(staticToken + md5Hex(version) + national);
};

export const getInstallIdentity = (store, device, packageName) => {
    const seed = store.identityId && Buffer.isBuffer(store.identityId)
        ? store.identityId
        : Buffer.from(String(store.phoneNumber || ''), 'utf8');
    const h = (label) => createHash('sha256').update(seed).update(label).digest();
    const tag = (label) => h(label).subarray(0, 16).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');
    const sourceDir = `/data/app/~~${tag('apkdir')}/${packageName}-${tag('pkgdir')}/base.apk`;
    let incremental = device?.osBuildIncremental;
    if (!incremental) {
        const f = h('firmware');
        const model = String(device?.modelId || '');
        if (/^SM-/i.test(model)) {
            incremental = model.replace(/^SM-/i, '').toUpperCase() + 'XXU' + String(1 + f[0] % 3) +
                'ABC'[f[1] % 3] + 'X' + 'ABCDEFGHIJKL'[f[2] % 12] + String(1 + f[3] % 9);
        }
        else {
            incremental = String(10000000 + f.readUInt32BE(4) % 90000000);
        }
    }
    return { did: `${device?.osBuildNumber || 'UP1A.231005.007'}.${incremental}`, sourceDir };
};

export const deviceAid = (store) => {
    const seed = store.identityKeyPair?.public ? Buffer.from(store.identityKeyPair.public) : Buffer.from(String(store.phoneNumber || ''), 'utf8');
    return createHash('sha256').update(seed).update('aid').digest('base64');
};

const simAbsent = (meta) => {
    const mcc = meta?.mcc != null ? String(meta.mcc).trim() : '';
    return !/^\d+$/.test(mcc) || /^0+$/.test(mcc);
};
const mnc3 = (mnc) => {
    const s = String(mnc == null ? '' : mnc).trim();
    return /^\d{1,3}$/.test(s) ? s.padStart(3, '0') : '000';
};
const operatorNameFor = (store, meta) => {
    if (simAbsent(meta)) return '';
    const given = store?.simOperator || process.env.WA_SIM_OPERATOR;
    if (given) return String(given).trim();
    return OPERATOR_NAMES[`${String(meta.mcc).trim()}-${Number(meta.mnc)}`] || '';
};
const decimalMark = (meta) => {
    if (!meta?.lg) return '.';
    try {
        const parts = new Intl.NumberFormat(meta.lg + (meta.lc ? '-' + meta.lc : ''), { numberingSystem: 'latn' }).formatToParts(1.5);
        return parts.find(p => p.type === 'decimal')?.value === ',' ? ',' : '.';
    }
    catch {
        return '.';
    }
};
const deviceRam = (device, meta) => {
    const n = Number(device?.ram);
    const ram = Number.isFinite(n) && n > 0 ? n : 5.62;
    return percentEncode(String(Number(ram.toFixed(2))).replace('.', decimalMark(meta)));
};
export const buildClientMetrics = (attempt, meta, method) => {
    let json = `{"attempts":${attempt == null ? 1 : attempt},"app_campaign_download_source":"google-play|unknown"`;
    if (method === 'voice') json += `,"is_sim_absent":${simAbsent(meta) ? 'true' : 'false'}`;
    if (method === 'flash') json += `,"is_sim_number":${simAbsent(meta) ? '-1' : '1'}`;
    if (method === 'exist') json += ',"was_activated_from_stub":false';
    return encodeURIComponent(json + '}');
};
const codeEntryMethod = (device, method) => {
    if (!device || device.os !== 'android') return '1';
    return /^(voice|email_otp|wa_old)$/.test(String(method || 'sms').toLowerCase()) ? '1' : '2';
};
const getAppPid = (store) => {
    if (store._appPid) return store._appPid;
    const seed = Buffer.isBuffer(store.identityId) ? store.identityId : Buffer.from(String(store.phoneNumber || ''), 'utf8');
    const h = createHash('sha256').update(seed).update('pid').digest();
    store._appPid = String(1024 + (h.readUInt32BE(0) % (32768 - 1024)));
    return store._appPid;
};

export const getRequestVerificationCodeParameters = (store, method, meta, device, attempt) => {
    if (device?.os === 'android') {
        const wantsFlash = method === 'flash';
        const noSim = simAbsent(meta);
        const simMcc = noSim ? '000' : meta.mcc;
        const simMnc = noSim ? '000' : mnc3(meta.mnc);
        const phoneAllowed = wantsFlash || !!store.phonePermission;
        const { cc } = parsePhone(store.phoneNumber);
        return [
            'method', method,
            'sim_mcc', simMcc,
            'sim_mnc', simMnc,
            'reason', '',
            'mcc', simMcc,
            'mnc', simMnc,
            'feo2_query_status', 'success_get_client_capabilities',
            'db', '1',
            'sim_type', noSim ? '0' : '1',
            'recaptcha', '%7B%22stage%22%3A%22ABPROP_DISABLED%22%7D',
            'network_radio_type', '1',
            'prefer_sms_over_flash', wantsFlash ? 'true' : 'false',
            'simnum', phoneAllowed && !noSim ? '1' : '0',
            'airplane_mode_type', '0',
            'client_metrics', buildClientMetrics(attempt, meta, method),
            'mistyped', !phoneAllowed ? '7' : (noSim ? '6' : '0'),
            'advertising_id', EU_REGION_CCS.has(cc) ? null : (store.advertisingId || null),
            'hasinrc', '1',
            'roaming_type', '0',
            'device_ram', deviceRam(device, meta),
            'first_api_level', firstApiLevelFor(device),
            'education_screen_displayed', 'false',
            'pid', getAppPid(store),
            'cellular_strength', noSim ? '5' : '4',
            'backup_token', store.backupToken ? percentEncode(store.backupToken) : '',
            'tos_version', TOS_VERSION_CCS.has(cc) ? '5' : null,
            'call_log_permission', phoneAllowed ? 'true' : 'false',
            'manage_call_permission', phoneAllowed ? 'true' : 'false',
            'clicked_education_link', 'false',
            'aid', percentEncode(deviceAid(store)),
            'hasav', method === 'sms' ? '2' : null,
            'push_code', null
        ];
    }
    return ['method', method];
};

const REGISTER_DEVICE_FIELDS = new Set([
    'backup_token', 'sim_mnc', 'device_ram', 'db', 'network_radio_type', 'pid',
    'cellular_strength', 'hasinrc', 'aid', 'mcc', 'mnc', 'sim_mcc',
    'roaming_type', 'mistyped', 'airplane_mode_type', 'sim_type', 'simnum',
    'recaptcha', 'first_api_level', 'tos_version'
]);
export const getRegisterDeviceParameters = (store, meta, device) => {
    if (!device || device.os !== 'android') return [];
    const pairs = getRequestVerificationCodeParameters(store, store.codeMethod || 'sms', meta, device, 0);
    const out = [];
    for (let i = 0; i < pairs.length; i += 2) {
        if (REGISTER_DEVICE_FIELDS.has(pairs[i]) && pairs[i + 1] != null) out.push(pairs[i], pairs[i + 1]);
    }
    return out;
};

const EXIST_DEVICE_FIELDS = new Set([
    'backup_token', 'sim_mcc', 'sim_mnc', 'mcc', 'mnc', 'device_ram', 'db',
    'network_radio_type', 'pid', 'cellular_strength', 'hasinrc', 'aid',
    'roaming_type', 'airplane_mode_type', 'recaptcha', 'tos_version'
]);
export const getExistDeviceParameters = (store, meta, device) => {
    if (!device || device.os !== 'android') return [];
    const pairs = getRequestVerificationCodeParameters(store, 'sms', meta, device, 0);
    const out = [];
    for (let i = 0; i < pairs.length; i += 2) {
        if (EXIST_DEVICE_FIELDS.has(pairs[i]) && pairs[i + 1] != null) out.push(pairs[i], pairs[i + 1]);
    }
    const operator = percentEncode(operatorNameFor(store, meta));
    out.push(
        'sim_operator_name', operator,
        'network_operator_name', operator,
        'sim_state', simAbsent(meta) ? '1' : '5',
        'read_phone_permission_granted', store.phonePermission ? '1' : '0',
        'feo2_query_status', 'did_not_query',
        'client_metrics', buildClientMetrics(store.existAttempts || 1, meta, 'exist')
    );
    return out;
};

export const encryptPayload = (plaintext) => {
    const ephemeral = Curve.generateKeyPair();
    const shared = Curve.sharedKey(ephemeral.private, REGISTRATION_PUBLIC_KEY);
    const iv = Buffer.alloc(12);
    const cipher = createCipheriv('aes-256-gcm', shared, iv);
    const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return toBase64Url(Buffer.concat([Buffer.from(ephemeral.public), enc, tag]));
};

const buildIosPayloadPairs = (store, device, endpoint, ctx, extraPairs) => {
    const pairs = [
        'cc', ctx.cc,
        'in', ctx.national,
        'type', '0',
        'rc', String(RELEASE_CHANNEL),
        'lg', ctx.meta.lg,
        'lc', ctx.meta.lc,
        'authkey', ctx.authkey
    ];
    if (ctx.vname) pairs.push('vname', ctx.vname);
    pairs.push(
        'e_regid', ctx.e_regid,
        'e_keytype', ctx.e_keytype,
        'e_ident', ctx.e_ident,
        'e_skey_id', ctx.e_skey_id,
        'e_skey_val', ctx.e_skey_val,
        'e_skey_sig', ctx.e_skey_sig,
        'fdid', ctx.fdid,
        'expid', ctx.expid,
        'access_session_id', getAccessSessionId(store, device),
        'tos_version', '5',
        'reg_client_event_ts', String(Date.now())
    );
    if (endpoint === '/exist') {
        pairs.push(
            'offline_ab', percentEncodeAllBytes('{}'),
            'push_token', ctx.pushToken ? percentEncodeAllBytes(ctx.pushToken) : null,
            'recovery_token_error', '-25300',
            'token', ctx.token,
            'client_metrics', '%7B%7D',
            'ios_id', ctx.iosId
        );
    }
    else if (endpoint === '/code') {
        pairs.push(
            'method', extraPairs?.length ? extraPairs[1] : (store.codeMethod || 'sms'),
            'ios_id', ctx.iosId,
            'token', ctx.token
        );
    }
    else if (endpoint === '/register') {
        pairs.push('code', extraPairs?.length ? extraPairs[1] : null, 'entered', '1', 'ios_id', ctx.iosId);
    }
    pairs.push('id', toBase64Url(store.identityId).replace(/=+$/, '').length ? Array.from(store.identityId).map(b => '%' + b.toString(16).toUpperCase().padStart(2, '0')).join('') : '', 't', String(Math.floor(Date.now() / 1000)));
    return pairs;
};

export const buildPayload = async (store, waVersion, useToken, extraPairs, endpoint, options = {}) => {
    const device = store.device;
    const { cc, national } = parsePhone(store.phoneNumber);
    const meta = getCountryMeta(cc, store);
    const token = useToken ? computeRegistrationToken(store, waVersion, national, options) : null;
    const fdid = device.os === 'android' ? store.fdid.toLowerCase() : store.fdid.toUpperCase();
    const authKeyRaw = stripKeyPrefix(store.noiseKeyPair.public);
    const nonceB64 = toBase64UrlNoPad(authKeyRaw);
    const pushToken = options.pushToken !== undefined
        ? options.pushToken
        : (options.skipPush ? null : await (options.getPushToken || defaultGetPushToken)(store, device));
    if (device.os !== 'android') {
        const iosCtx = {
            cc,
            national,
            meta,
            fdid,
            authkey: toBase64Url(authKeyRaw),
            vname: buildVerifiedNameCertificate(store, device),
            e_regid: toBase64Url(intToBytes(store.registrationId, 4)),
            e_keytype: toBase64Url(Buffer.from([SIGNAL_KEY_TYPE])),
            e_ident: toBase64Url(stripKeyPrefix(store.identityKeyPair.public)),
            e_skey_id: toBase64Url(intToBytes(signedPreKeyIdOf(store), 3)),
            e_skey_val: toBase64Url(signedPreKeyPublic(store)),
            e_skey_sig: toBase64Url(store.signedPreKey.signature),
            expid: toBase64UrlNoPad(store.deviceId),
            token: computeRegistrationToken(store, waVersion, national, options),
            pushToken,
            iosId: store._iosId || (store._iosId = toBase64UrlNoPad(randomBytes(16)))
        };
        return buildForm(buildIosPayloadPairs(store, device, endpoint, iosCtx, extraPairs));
    }
    const apkMaterial = materialFromStore(store, options);
    const install = apkMaterial ? getInstallIdentity(store, device, apkMaterial.packageName) : null;
    if (!store._gaToken) store._gaToken = null;
    let attestFields = [];
    if (!options.skipAttestation) {
        const fieldsFn = options.attestationFields || defaultAttestationFields;
        attestFields = await fieldsFn(device, nonceB64, {
            pushToken,
            authKeyRaw,
            apkMaterial,
            install,
            ga: store._gaToken || undefined,
            gi: store._giToken || undefined
        });
        const gaVal = attestFields[attestFields.indexOf('_ga') + 1];
        const giVal = attestFields[attestFields.indexOf('_gi') + 1];
        if (gaVal) store._gaToken = gaVal;
        if (giVal) store._giToken = giVal;
    }
    const basePairs = [
        'cc', cc,
        'in', national,
        'rc', String(RELEASE_CHANNEL),
        'lg', meta.lg,
        'lc', meta.lc,
        'authkey', toBase64UrlNoPad(authKeyRaw),
        'vname', buildVerifiedNameCertificate(store, device),
        'e_regid', toBase64UrlNoPad(intToBytes(store.registrationId, 4)),
        'e_keytype', toBase64UrlNoPad(Buffer.from([SIGNAL_KEY_TYPE])),
        'e_ident', toBase64UrlNoPad(stripKeyPrefix(store.identityKeyPair.public)),
        'e_skey_id', toBase64UrlNoPad(intToBytes(signedPreKeyIdOf(store), 3)),
        'e_skey_val', toBase64UrlNoPad(signedPreKeyPublic(store)),
        'e_skey_sig', toBase64UrlNoPad(store.signedPreKey.signature),
        'fdid', fdid,
        'expid', toBase64UrlNoPad(store.deviceId),
        'id', percentEncode(store.identityId),
        'access_session_id', getAccessSessionId(store, device),
        'token', token,
        ...attestFields
    ];
    const extra = extraPairs || (endpoint === '/exist' ? getExistDeviceParameters(store, meta, device) : null);
    return buildForm(reorderRegistrationPairs(extra ? basePairs.concat(extra) : basePairs, endpoint, device));
};

const buildRequestHeaders = (device, waVersion, path, bodyLength, authHeader, extra = {}) => {
    const uaPlatform = device.os === 'android'
        ? (device.business ? 'SMBA' : 'Android')
        : (device.business ? 'SMB iOS' : 'iOS');
    if (device.os === 'android') {
        const uaToken = (v) => String(v ?? '').replace(/[^,.\w\-()]/g, '_');
        const headers = {
            'User-Agent': `WhatsApp/${waVersion} ${uaPlatform}/${uaToken(device.osVersion)} Device/${uaToken(device.manufacturer)}-${uaToken(device.modelId)}`,
            WaMsysRequest: '1',
            request_token: randomUUID().toUpperCase(),
            'Content-Type': 'application/x-www-form-urlencoded',
            Connection: 'Keep-Alive',
            'Accept-Encoding': 'gzip'
        };
        const out = {};
        for (const name of Object.keys(headers)) {
            if (name === 'Connection') {
                out['Content-Length'] = String(bodyLength);
                out.Host = 'v.whatsapp.net';
            }
            out[name] = headers[name];
            if (name === 'WaMsysRequest' && authHeader) out.Authorization = authHeader;
        }
        return out;
    }
    const model = String(device.uaModel || device.model || 'iPhone').trim().replace(/\s+/g, '_');
    const out = {
        'User-Agent': `WhatsApp/${waVersion} ${uaPlatform}/${device.osVersion} Device/${model}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        priority: 'u=3, i',
        'x-fb-client-ip': 'True',
        'x-fb-friendly-name': path === '/pre_pn_client_log' ? 'registration_pre_pn_fetch' : 'registration_session_fetch',
        'x-fb-request-analytics-tags': '{"network_tags":{"product":"306069495113","request_category":"api","purpose":"none","retry_attempt":"0"}}',
        'x-fb-server-cluster': 'True',
        'x-tigon-is-retry': 'False',
        'x-fb-conn-uuid-client': randomBytes(16).toString('hex'),
        'x-fb-http-engine': 'Tigon/MNS/TCP',
        'Content-Length': String(bodyLength)
    };
    if (authHeader) out.Authorization = authHeader;
    return out;
};

export const buildEncBody = (enc, device, bodyAttestation) => {
    const value = device.os === 'android' ? enc.replace(/=+$/, '') : enc.replace(/=/g, '%3D');
    return `ENC=${value}${bodyAttestation ? `&H=${bodyAttestation}` : ''}`;
};

const httpsPost = ({ path: endpoint, body, headers, query, options }) => new Promise((resolve, reject) => {
    const bodyBuf = Buffer.from(body, 'utf8');
    const fullPath = `/v2${endpoint}${query ? `?${query}` : ''}`;
    const req = https.request({
        hostname: 'v.whatsapp.net',
        port: 443,
        path: fullPath,
        method: 'POST',
        timeout: options?.timeoutMs || 20000,
        headers: { ...headers, 'Content-Length': String(bodyBuf.length) }
    }, res => {
        const chunks = [];
        res.on('data', d => chunks.push(d));
        res.on('end', async () => {
            let buf = Buffer.concat(chunks);
            if (/gzip/i.test(String(res.headers['content-encoding'] || ''))) {
                try {
                    buf = await gunzip(buf);
                }
                catch {
                    // keep raw
                }
            }
            const text = buf.toString('utf8');
            if (res.statusCode !== 200) {
                return reject(new Boom(`HTTP ${res.statusCode} ${endpoint}: ${text}`, { statusCode: res.statusCode >= 400 ? res.statusCode : 502 }));
            }
            try {
                resolve(JSON.parse(text));
            }
            catch {
                resolve({ raw: text });
            }
        });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Boom(`HTTPS timeout on ${endpoint}`, { statusCode: 408 })));
    req.write(bodyBuf);
    req.end();
});

export const sendEncrypted = async (endpoint, plaintext, store, waVersion, options = {}) => {
    const device = store.device;
    let enc = encryptPayload(plaintext);
    if (device.os === 'android') enc = enc.replace(/=+$/, '');
    let bodyAtt = { ...EMPTY_BODY };
    if (!options.skipAttestation) {
        const attBodyFn = options.attestBody || defaultAttestBody;
        bodyAtt = await attBodyFn(enc, device, {
            noisePubB64: stripKeyPrefix(store.noiseKeyPair.public).toString('base64')
        });
    }
    const body = buildEncBody(enc, device, bodyAtt.bodyAttestation);
    const headers = buildRequestHeaders(device, waVersion, endpoint, body.length, bodyAtt.authorizationHeader);
    const mirrorQuery = device.os === 'android' && (endpoint === '/code' || endpoint === '/register') ? plaintext : undefined;
    const transport = options.transport || httpsPost;
    return transport({ path: endpoint, body, headers, query: mirrorQuery, options });
};

export const sendRequest = async (store, endpoint, waVersion, useToken, extraPairs, options = {}) => {
    const plaintext = await buildPayload(store, waVersion, useToken, extraPairs, endpoint, options);
    return sendEncrypted(endpoint, plaintext, store, waVersion, options);
};

const readVersionCache = (key) => {
    const hit = versionCache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > VERSION_CACHE_TTL_MS) {
        versionCache.delete(key);
        return null;
    }
    return hit.value;
};
const writeVersionCache = (key, value) => {
    if (value) versionCache.set(key, { value, at: Date.now() });
    return value;
};
export const clearVersionCache = () => versionCache.clear();
export const compareVersions = (a, b) => {
    const pa = String(a).split('.').map(Number);
    const pb = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d) return d;
    }
    return 0;
};
const versionFetch = (options) => options.fetchImpl || globalThis.fetch;

export const fetchIosVersion = async (business = false, options = {}) => {
    const key = business ? 'ios-business' : 'ios-personal';
    const hit = readVersionCache(key);
    if (hit) return hit;
    const bundleId = business ? IOS_BUSINESS_BUNDLE_ID : IOS_BUNDLE_ID;
    try {
        const res = await versionFetch(options)(`https://itunes.apple.com/lookup?bundleId=${bundleId}`, {
            headers: { 'User-Agent': IOS_USER_AGENT },
            signal: AbortSignal.timeout(options.timeoutMs || 8000)
        });
        const json = await res.json();
        let version = json?.results?.[0]?.version || IOS_VERSION_FALLBACK;
        if (!version.startsWith('2.')) version = `2.${version}`;
        if (compareVersions(version, IOS_VERSION_FALLBACK) < 0) version = IOS_VERSION_FALLBACK;
        return writeVersionCache(key, version);
    }
    catch {
        return IOS_VERSION_FALLBACK;
    }
};

export const fetchAndroidVersion = async (business = false, options = {}) => {
    const key = business ? 'android-business' : 'android-personal';
    const hit = readVersionCache(key);
    if (hit) return hit;
    try {
        const { fetchPlayVersion } = await import('./play-store.js');
        const version = await fetchPlayVersion(business, { fetch: options.fetchImpl, retryDelayMs: options.playRetryDelayMs });
        if (version?.versionName) {
            const name = compareVersions(version.versionName, ANDROID_VERSION_FALLBACK) >= 0
                ? version.versionName : ANDROID_VERSION_FALLBACK;
            return writeVersionCache(key, name);
        }
    }
    catch {
        // fall through to pinned version
    }
    return ANDROID_VERSION_FALLBACK;
};

export const fetchWaVersion = async (device, options = {}) => {
    if (options.version) return String(options.version);
    if (process.env.WA_VERSION) return process.env.WA_VERSION;
    const material = device?.os === 'android' ? materialFromStore({ device }, options) : null;
    if (material?.apkVersion) return material.apkVersion;
    if (device?.os === 'android') return fetchAndroidVersion(!!device.business, options);
    return fetchIosVersion(!!device?.business, options);
};

export const adoptCanonicalNumber = (store, result) => {
    const canonical = result?.login ? String(result.login).replace(/\D/g, '') : null;
    if (canonical && canonical !== String(store.phoneNumber)) {
        result.canonicalPhoneNumber = canonical;
        result.typedPhoneNumber = String(store.phoneNumber);
        store.phoneNumber = canonical;
    }
    return result;
};

export const isSuccessfulStatus = (status) => status === 'ok' || status === 'sent' || status === 'verified';

export const checkIfRegistered = async (store, options = {}) => {
    const version = await fetchWaVersion(store.device, options);
    return sendRequest(store, '/exist', version, false, null, options);
};

export const assertRegistrationKeys = async (store, options = {}) => {
    const version = await fetchWaVersion(store.device, options);
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            store.existAttempts = (store.existAttempts || 0) + 1;
            const result = await sendRequest(store, '/exist', version, false, null, options);
            if (result?.reason === 'incorrect') return true;
            if (attempt === 1 && result?.status && result.status !== 'ok') return true;
        }
        catch {
            return true;
        }
    }
    return false;
};

const applyName = (store, opts) => {
    if (!opts || opts.name === undefined || opts.name === null) return;
    const clean = normalizePushName(opts.name);
    if (clean) {
        store.name = clean;
        store.pendingPushName = clean;
    }
};

export const requestSmsCode = async (store, method = 'sms', options = {}) => {
    applyName(store, options);
    const device = store.device || resolveDeviceProfile(options.device);
    store.device = device;
    if (method === 'flash' && device.os !== 'android') {
        throw new Boom('Flash call verification is Android-only', { statusCode: 405 });
    }
    await ensureAndroidMaterial(store, options);
    const version = await fetchWaVersion(device, options);
    store.version = version;
    const { cc } = parsePhone(store.phoneNumber);
    const meta = getCountryMeta(cc, store);
    const fallback = method === 'wa_old' ? 'sms' : 'sms';
    const tryMethod = async (m) => {
        let lastReason = null;
        let attempt = 1;
        for (;;) {
            store.codeAttempts = (store.codeAttempts || 0) + 1;
            const extra = getRequestVerificationCodeParameters(store, m, meta, device, store.codeAttempts);
            const result = await sendRequest(store, '/code', store.version, true, extra, options);
            const status = result?.status;
            if (isSuccessfulStatus(status)) {
                store.codeMethod = m;
                store.codePending = true;
                return result;
            }
            const reason = result?.reason || status || '';
            if (/too_recent|too_many|too_many_guesses|too_many_all_methods/i.test(reason)) {
                throw new Boom(`code already sent recently (${reason})`, { statusCode: 429, data: result });
            }
            if (reason === 'no_routes') {
                return { _noRoutes: true, method: m };
            }
            if (result?.custom_block_screen) {
                throw new Boom(`WhatsApp security block: ${result.custom_block_screen.body || 'blocked'}`, { statusCode: 403, data: result });
            }
            if (reason === lastReason) {
                throw new Boom(`Registration error (${m}): ${reason || 'no status'}`, { statusCode: 502, data: result });
            }
            lastReason = reason;
            attempt++;
            if (attempt > MAX_CODE_REQUEST_ATTEMPTS) {
                throw new Boom(`Registration giving up after ${MAX_CODE_REQUEST_ATTEMPTS} attempts`, { statusCode: 502, data: result });
            }
        }
    };
    let result = await tryMethod(method);
    if (result?._noRoutes) {
        result = await tryMethod(fallback);
    }
    if (result?._noRoutes) {
        throw new Boom('Registration blocked (no_routes)', { statusCode: 403 });
    }
    return result;
};

const decodeOrNull = (b64) => {
    if (!b64) return null;
    for (const alphabet of ['base64', 'base64url']) {
        try {
            const out = Buffer.from(String(b64), alphabet);
            if (out.length) return out;
        }
        catch {
            // try next
        }
    }
    return null;
};

const is2FARequired = (response) => {
    const r = String(response?.reason || '').toLowerCase();
    return r === '2fa_required' || r === 'security_code' || r === 'two_factor_required';
};

const handleChallenge = async (store, version, initial, options) => {
    let response = initial;
    for (;;) {
        const image = decodeOrNull(response.image_blob);
        const audio = decodeOrNull(response.audio_blob);
        const answer = typeof options.solveCaptcha === 'function'
            ? await options.solveCaptcha({ image, audio, response }) : null;
        if (!answer) {
            const err = new Boom('Registration needs a CAPTCHA solved', { statusCode: 403 });
            err.captcha = { image, audio };
            err.raw = response;
            throw err;
        }
        response = await sendRequest(store, '/challenge', version, true, ['code', String(answer).replace(/\D/g, '')], options);
        if (isSuccessfulStatus(response?.status)) {
            store.registered = true;
            store.codePending = false;
            store.codeMethod = null;
            return adoptCanonicalNumber(store, response);
        }
        if (response?.image_blob || response?.audio_blob) continue;
        if (is2FARequired(response)) return handle2FA(store, version, options);
        throw new Boom(`Registration CAPTCHA refused: ${response?.reason || response?.status}`, { statusCode: 403 });
    }
};

const handle2FA = async (store, version, options) => {
    const pin = typeof options.twoFactorPin === 'function' ? await options.twoFactorPin() : null;
    if (!pin) {
        throw new Boom('This number has two-step verification enabled; pass twoFactorPin', { statusCode: 401 });
    }
    const response = await sendRequest(store, '/security', version, true, ['code', String(pin).replace(/\D/g, '')], options);
    if (isSuccessfulStatus(response?.status)) {
        store.registered = true;
        store.codePending = false;
        store.codeMethod = null;
        return adoptCanonicalNumber(store, response);
    }
    throw new Boom(`Two-step verification PIN refused: ${response?.reason || response?.status}`, { statusCode: 401 });
};

export const verifyCode = async (store, code, options = {}) => {
    applyName(store, options);
    const device = store.device || resolveDeviceProfile(options.device);
    store.device = device;
    await ensureAndroidMaterial(store, options);
    const version = await fetchWaVersion(device, options);
    store.version = version;
    const normalized = String(code ?? '').replace(/\D/g, '');
    const { cc } = parsePhone(store.phoneNumber);
    const meta = getCountryMeta(cc, store);
    const operator = percentEncode(operatorNameFor(store, meta));
    const extra = [
        'code', normalized,
        'sim_operator_name', operator,
        'passkey_login_status', 'not_attempted',
        'network_operator_name', operator,
        'entered', codeEntryMethod(device, store.codeMethod || options.method),
        'has_play_store', 'true',
        ...getRegisterDeviceParameters(store, meta, device)
    ];
    const result = await sendRequest(store, '/register', version, device.os !== 'android', extra, options);
    const status = result?.status;
    if (isSuccessfulStatus(status)) {
        store.registered = true;
        store.codePending = false;
        store.codeMethod = null;
        return adoptCanonicalNumber(store, result);
    }
    if (result?.image_blob || result?.audio_blob) return handleChallenge(store, version, result, options);
    if (is2FARequired(result)) return handle2FA(store, version, options);
    const reason = result?.reason || '';
    if (reason === 'missing') {
        throw new Boom('Verification failed: code expired or already used', { statusCode: 410, data: result });
    }
    if (/bad_code|code_invalid|wrong/.test(reason)) {
        throw new Boom('Verification failed: wrong code entered', { statusCode: 401, data: result });
    }
    if (/too_many/.test(reason)) {
        throw new Boom('Verification failed: too many wrong attempts', { statusCode: 429, data: result });
    }
    if (result?.pending === 'app_store_age' || reason === 'consent') {
        throw new Boom('Verification failed: WhatsApp requires an age-consent signal', { statusCode: 403, data: result });
    }
    throw new Boom(`Verification failed: ${reason || JSON.stringify(result)}`, { statusCode: 400, data: result });
};

export const checkNumberStatus = async (phoneNumber, options = {}) => {
    const device = resolveDeviceProfile(options.device, options.env);
    const store = createNativeStore(phoneNumber, { ...options, device });
    if (device.os === 'android') {
        try {
            await ensureAndroidMaterial(store, options);
        }
        catch {
            throw new Boom('checkNumberStatus on Android needs APK material', { statusCode: 400 });
        }
    }
    const version = await fetchWaVersion(device, options);
    try {
        const existing = await sendRequest(store, '/exist', version, false, null, options);
        if (existing?.status === 'ok') return { active: true, usable: true, status: 'registered' };
        if (existing?.custom_block_screen) return { active: true, usable: false, status: 'registered_blocked' };
    }
    catch {
        // fall through to code probe
    }
    const { cc } = parsePhone(store.phoneNumber);
    const meta = getCountryMeta(cc, store);
    for (const method of ['wa_old', 'sms']) {
        try {
            const extra = getRequestVerificationCodeParameters(store, method, meta, device, 1);
            const result = await sendRequest(store, '/code', version, true, extra, options);
            if (isSuccessfulStatus(result?.status)) {
                return method === 'wa_old'
                    ? { active: true, usable: true, status: 'registered' }
                    : { active: false, usable: true, status: 'not_registered' };
            }
            if (result?.custom_block_screen) return { active: true, usable: false, status: 'registered_blocked' };
        }
        catch {
            // try next method
        }
    }
    return { active: null, usable: null, status: 'unknown' };
};

export const saveNativeStore = async (filePath, store) => {
    await fs.promises.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
    const tmp = `${filePath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify(store, BufferJSON.replacer), { mode: 0o600 });
    await fs.promises.rename(tmp, filePath);
};

export const loadNativeStore = async (filePath) => {
    const text = await fs.promises.readFile(filePath, 'utf8');
    return JSON.parse(text, BufferJSON.reviver);
};

export const nativeStoreToAuthCreds = (store) => {
    const digits = String(store.phoneNumber || '').replace(/\D/g, '');
    const device = store.device || resolveDeviceProfile();
    const { cc } = parsePhone(digits);
    const meta = getCountryMeta(cc, store);
    return {
        noiseKey: store.noiseKeyPair,
        pairingEphemeralKeyPair: Curve.generateKeyPair(),
        signedIdentityKey: store.identityKeyPair,
        signedPreKey: {
            keyPair: store.signedPreKey.keyPair || {
                public: stripKeyPrefix(store.signedPreKey.public),
                private: store.signedPreKey.private
            },
            signature: store.signedPreKey.signature,
            keyId: signedPreKeyIdOf(store)
        },
        registrationId: store.registrationId,
        advSecretKey: store.advSecretKey || randomBytes(32).toString('base64'),
        me: store.registered ? { id: `${digits}@s.whatsapp.net`, name: store.name || 'User' } : undefined,
        account: store.account || undefined,
        signalIdentities: [],
        processedHistoryMessages: [],
        nextPreKeyId: 1,
        firstUnuploadedPreKeyId: 1,
        accountSyncCounter: 0,
        accountSettings: { unarchiveChats: false },
        registered: !!store.registered,
        pairingCode: undefined,
        lastPropHash: undefined,
        routingInfo: undefined,
        additionalData: {
            phoneNumber: digits,
            device,
            version: store.version,
            fdid: store.fdid,
            deviceId: store.deviceId,
            meta,
            name: store.name || 'User',
            connectionLc: store.connectionLc || 0,
            connectAttemptCount: 0,
            apkMaterial: store.apkMaterial || undefined
        }
    };
};


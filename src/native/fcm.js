/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import https from 'https';
import { gzipSync, gunzipSync } from 'zlib';
import { createHash, randomBytes } from 'crypto';
import { receiveFcmPushCode } from './fcm-mcs.js';

/* Firebase Cloud Messaging registration adapted from whalibmob (MIT, Kunboruto20). */
export const FCM_CONFIG = {
    personal: {
        projectId: 'whatsapp-messenger',
        appId: '1:293955441834:android:7373a2d0bdfa3228',
        apiKey: 'AIzaSyCGOJbGQ95SWrXxl8wk-_cRQZcJl42bvDU',
        senderId: '293955441834',
        packageName: 'com.whatsapp',
        certSha1: '38a0f7d505fe18fec64fbf343ecaaaf310dbd799'
    },
    business: {
        projectId: 'whatsapp-messenger',
        appId: '1:293955441834:android:7373a2d0bdfa3228',
        apiKey: 'AIzaSyCGOJbGQ95SWrXxl8wk-_cRQZcJl42bvDU',
        senderId: '293955441834',
        packageName: 'com.whatsapp.w4b',
        certSha1: '38a0f7d505fe18fec64fbf343ecaaaf310dbd799'
    }
};
const CHECKIN_URL = 'https://android.clients.google.com/checkin';
const REGISTER_URL = 'https://android.clients.google.com/c2dm/register3';
const FIS_URL = 'https://firebaseinstallations.googleapis.com/v1/projects/%s/installations';
const HTTP_TIMEOUT_MS = 15000;
const FID_BYTES = 17;
const FID_LENGTH = 22;
const REGISTER3_RETRYABLE = new Set(['PHONE_REGISTRATION_ERROR', 'SERVICE_NOT_AVAILABLE', 'INTERNAL_SERVER_ERROR']);
export const REGISTER3_MAX_ATTEMPTS = 4;
const REGISTER3_BACKOFF_MS = [1500, 4000, 6500];

export const pbVarint = (value) => {
    let v = typeof value === 'bigint' ? value : BigInt(Math.trunc(value));
    if (v < 0n) {
        v += 1n << 64n;
    }
    const out = [];
    do {
        let byte = Number(v & 0x7fn);
        v >>= 7n;
        if (v > 0n) {
            byte |= 0x80;
        }
        out.push(byte);
    } while (v > 0n);
    return Buffer.from(out);
};
const pbTag = (field, wire) => pbVarint((field << 3) | wire);
const pbInt = (field, n) => Buffer.concat([pbTag(field, 0), pbVarint(n)]);
const pbBool = (field, b) => Buffer.concat([pbTag(field, 0), pbVarint(b ? 1 : 0)]);
const pbBytes = (field, buf) => {
    const b = Buffer.from(buf);
    return Buffer.concat([pbTag(field, 2), pbVarint(b.length), b]);
};
const pbStr = (field, s) => pbBytes(field, Buffer.from(String(s), 'utf8'));

export const encodeCheckinRequest = () => {
    const now = Date.now();
    const build = Buffer.concat([
        pbStr(1, 'google/razor/flo:5.0.1/LRX22C/1602158:user/release-keys'),
        pbStr(2, 'flo'),
        pbStr(3, 'google'),
        pbStr(6, 'android-google'),
        pbInt(7, Math.floor(now / 1000)),
        pbInt(10, 30),
        pbStr(11, 'Nexus 7'),
        pbStr(12, 'asus'),
        pbStr(13, 'razor'),
        pbBool(14, false)
    ]);
    const event = Buffer.concat([
        pbStr(1, 'event_log_start'),
        pbInt(3, now)
    ]);
    const checkin = Buffer.concat([
        pbBytes(1, build),
        pbInt(2, 0),
        pbBytes(3, event),
        pbInt(9, 0)
    ]);
    const loggingId = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER);
    return Buffer.concat([
        pbInt(2, 0),
        pbBytes(4, checkin),
        pbStr(6, 'en_US'),
        pbInt(7, loggingId),
        pbStr(12, 'UTC'),
        pbInt(14, 3),
        pbInt(20, 0),
        pbInt(22, 0)
    ]);
};

export const decodeCheckinResponse = (buf) => {
    let i = 0;
    const out = { androidId: null, securityToken: null };
    const readVarint = () => {
        let result = 0n;
        let shift = 0n;
        while (i < buf.length) {
            const b = buf[i++];
            result |= BigInt(b & 0x7f) << shift;
            shift += 7n;
            if (!(b & 0x80)) {
                break;
            }
        }
        return result;
    };
    while (i < buf.length) {
        const key = Number(readVarint());
        const field = key >> 3;
        const wire = key & 7;
        if (wire === 0) {
            readVarint();
        }
        else if (wire === 1) {
            if (i + 8 > buf.length) {
                break;
            }
            const v = buf.readBigUInt64LE(i);
            i += 8;
            if (field === 7) out.androidId = v;
            if (field === 8) out.securityToken = v;
        }
        else if (wire === 2) {
            const len = Number(readVarint());
            i += len;
        }
        else if (wire === 5) {
            i += 4;
        }
        else {
            break;
        }
    }
    return out;
};

const httpPost = (url, body, headers, fetchImpl = globalThis.fetch) => new Promise((resolve, reject) => {
    if (fetchImpl && fetchImpl !== globalThis.fetch) {
        const u = new URL(url);
        fetchImpl(url, { method: 'POST', headers, body }).then(async res => {
            resolve({ status: res.status || 0, body: Buffer.from(await res.arrayBuffer()) });
        }).catch(reject);
        return;
    }
    const u = new URL(url);
    const req = https.request({
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: 'POST',
        headers: { ...headers, 'Content-Length': body.length }
    }, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
            let raw = Buffer.concat(chunks);
            if (/gzip/i.test(String(res.headers['content-encoding'] || ''))) {
                try {
                    raw = gunzipSync(raw);
                }
                catch {
                    // keep raw response
                }
            }
            resolve({ status: res.statusCode || 0, body: raw });
        });
        res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(HTTP_TIMEOUT_MS, () => req.destroy(new Boom('timed out', { statusCode: 408 })));
    req.write(body);
    req.end();
});

export const checkin = async ({ fetchImpl } = {}) => {
    const body = gzipSync(encodeCheckinRequest());
    const res = await httpPost(CHECKIN_URL, body, {
        'Content-Type': 'application/x-protobuffer',
        'Content-Encoding': 'gzip',
        'Accept-Encoding': 'gzip',
        'User-Agent': 'Android-Checkin/2.0 (generic JLS36G); gzip'
    }, fetchImpl);
    if (res.status < 200 || res.status >= 300) {
        throw new Boom(`checkin HTTP ${res.status}`, { statusCode: res.status });
    }
    const { androidId, securityToken } = decodeCheckinResponse(res.body);
    if (!androidId || !securityToken) {
        throw new Boom('checkin returned no android id', { statusCode: 502 });
    }
    return { androidId: androidId.toString(), securityToken: securityToken.toString() };
};

export const generateFid = () => {
    const raw = randomBytes(FID_BYTES);
    raw[0] = 0b01110000 | (raw[0] & 0b00001111);
    return raw.toString('base64url').slice(0, FID_LENGTH);
};

export const parseDurationSeconds = (text) => {
    const m = /^(\d+)s$/.exec(String(text || ''));
    return m ? parseInt(m[1], 10) : 0;
};

export const fisInstall = async (config, existingFid, { fetchImpl } = {}) => {
    const fid = existingFid || generateFid();
    const body = Buffer.from(JSON.stringify({
        fid,
        appId: config.appId,
        authVersion: 'FIS_v2',
        sdkVersion: 'a:17.0.0'
    }), 'utf8');
    const res = await httpPost(FIS_URL.replace('%s', config.projectId), body, {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        'User-Agent': 'Dalvik/2.1.0 (Linux; U; Android 11; Pixel 2 Build/RP1A.201005.004) FirebaseInstallations/17.0.0',
        'X-Firebase-Client': Buffer.from('{"heartbeats":[],"version":2}', 'utf8').toString('base64url'),
        'x-goog-api-key': config.apiKey,
        'X-Android-Package': config.packageName,
        'X-Android-Cert': config.certSha1.replace(/:/g, '').toUpperCase()
    }, fetchImpl);
    if (res.status < 200 || res.status >= 300) {
        throw new Boom(`FIS install HTTP ${res.status}`, { statusCode: res.status });
    }
    const parsed = JSON.parse(res.body.toString('utf8'));
    const auth = parsed.authToken || {};
    return {
        fid: parsed.fid || fid,
        authToken: auth.token || '',
        refreshToken: parsed.refreshToken || '',
        expiresAt: Math.floor(Date.now() / 1000) + parseDurationSeconds(auth.expiresIn)
    };
};

export const buildRegister3Body = (config, session) => {
    const form = {
        app: config.packageName,
        sender: config.senderId,
        device: session.androidId,
        cert: config.certSha1.replace(/:/g, '').toLowerCase(),
        app_ver: '1',
        target_ver: '30',
        info: '',
        'X-subtype': config.senderId,
        'X-subscription': config.senderId,
        'X-app_ver': '1',
        'X-osv': '30',
        'X-cliv': 'fiid-21.1.0',
        'X-gmsv': '240913000',
        'X-scope': '*',
        'X-appid': session.fid,
        'X-gmp_app_id': config.appId,
        'X-Goog-Firebase-Installations-Auth': session.fisAuthToken,
        'X-firebase-app-name-hash': ''
    };
    return Buffer.from(Object.keys(form)
        .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(form[k])}`)
        .join('&'), 'utf8');
};

export const register3Once = async (config, session, { fetchImpl } = {}) => {
    const body = buildRegister3Body(config, session);
    const res = await httpPost(REGISTER_URL, body, {
        Authorization: `AidLogin ${session.androidId}:${session.securityToken}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Android-GCM/1.5 (generic LRX22C)',
        app: config.packageName
    }, fetchImpl);
    if (res.status >= 500) {
        return { error: `HTTP ${res.status}`, retryable: true, needsCheckin: false };
    }
    if (res.status < 200 || res.status >= 300) {
        return { error: `HTTP ${res.status}`, retryable: false, needsCheckin: false };
    }
    const text = res.body.toString('utf8').trim();
    for (const line of text.split('\n')) {
        const eq = line.indexOf('=');
        if (eq <= 0) {
            continue;
        }
        const key = line.slice(0, eq).trim();
        const val = line.slice(eq + 1).trim();
        if (key === 'token' && val) {
            return { token: val };
        }
        if (key === 'Error') {
            const needsCheckin = val === 'AUTHENTICATION_FAILED';
            return { error: val, retryable: REGISTER3_RETRYABLE.has(val) || needsCheckin, needsCheckin };
        }
    }
    return { error: text.slice(0, 120) || 'empty response', retryable: false, needsCheckin: false };
};

export const isFcmEnabled = () => {
    const v = process.env.WA_FCM_PUSH;
    return v === undefined || !(v === '0' || v.toLowerCase() === 'false' || v === 'off');
};

const cached = (store) => store?.fcm?.token || null;

export const getFcmPushToken = async (store, device, options = {}) => {
    if (!isFcmEnabled() || !store) {
        return null;
    }
    const hit = cached(store);
    if (hit) {
        return hit;
    }
    const config = device?.business ? FCM_CONFIG.business : FCM_CONFIG.personal;
    const prev = store.fcm || {};
    try {
        let androidId = prev.androidId;
        let securityToken = prev.securityToken;
        if (!androidId || !securityToken) {
            const ids = await checkin(options);
            androidId = ids.androidId;
            securityToken = ids.securityToken;
            store.fcm = { ...store.fcm, androidId, securityToken };
        }
        let fis = await fisInstall(config, prev.fid, options);
        let token = null;
        let checkinRedone = false;
        for (let attempt = 1; attempt <= REGISTER3_MAX_ATTEMPTS; attempt++) {
            const result = await register3Once(config, {
                androidId,
                securityToken,
                fid: fis.fid,
                fisAuthToken: fis.authToken
            }, options);
            if (result.token) {
                token = result.token;
                break;
            }
            if (!result.retryable || attempt === REGISTER3_MAX_ATTEMPTS) {
                break;
            }
            if (result.needsCheckin && !checkinRedone) {
                checkinRedone = true;
                const ids = await checkin(options);
                androidId = ids.androidId;
                securityToken = ids.securityToken;
                fis = await fisInstall(config, fis.fid, options);
            }
            await new Promise(resolve => setTimeout(resolve, REGISTER3_BACKOFF_MS[Math.min(attempt - 1, REGISTER3_BACKOFF_MS.length - 1)]));
        }
        store.fcm = {
            ...store.fcm,
            androidId,
            securityToken,
            fid: fis.fid,
            fisAuthToken: fis.authToken,
            fisRefreshToken: fis.refreshToken,
            fisExpiresAt: fis.expiresAt,
            token: token || store.fcm?.token || null
        };
        return token;
    }
    catch {
        return null;
    }
};

export const receiveFcmCode = async (store, device, opts = {}) => {
    if (!isFcmEnabled() || !store) {
        return null;
    }
    if (!store.fcm?.androidId || !store.fcm?.securityToken) {
        await getFcmPushToken(store, device);
    }
    const s = store.fcm;
    if (!s?.androidId || !s?.securityToken) {
        return null;
    }
    const session = {
        androidId: s.androidId,
        securityToken: s.securityToken,
        persistentIds: Array.isArray(s.persistentIds) ? s.persistentIds : []
    };
    const code = await receiveFcmPushCode(session, opts);
    store.fcm = { ...store.fcm, persistentIds: session.persistentIds };
    return code;
};

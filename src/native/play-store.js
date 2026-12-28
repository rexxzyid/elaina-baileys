/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import DEVICE_PROFILE from './playstore-device-data.js';
import { PERSONAL_PACKAGE, extractMaterial } from './android-apk.js';
import { createHash } from 'crypto';

/* Google Play APK download flow adapted from whalibmob (MIT, Kunboruto20). */
const AURORA_DISPENSER_URL = 'https://auroraoss.com/api/auth';
const AURORA_USER_AGENT = 'com.aurora.store-4.6.1-70';
const FDFE_BASE_URL = 'https://android.clients.google.com/fdfe';
const DETAILS_URL = `${FDFE_BASE_URL}/details`;
const PURCHASE_URL = `${FDFE_BASE_URL}/purchase`;
const DELIVERY_URL = `${FDFE_BASE_URL}/delivery`;
const X_DFE_ENCODED_TARGETS = 'CAESN/qigQYC2AMBFfUbyA7SM5Ij/CvfBoIDgxXrBPsDlQUdMfOLAfoFrwEHgAcBrQYhoA0cGt4MKK0Y2gI';
const FALLBACK_FINSKY_USER_AGENT = 'Android-Finsky/41.2.29-23 [0] [PR] 639844241 (api=3,versionCode=84122900,sdk=34,device=lynx,hardware=lynx,product=lynx,platformVersionRelease=14,model=Pixel%207a,buildId=UQ1A.231205.015,isWideScreen=0,supportedAbis=arm64-v8a;armeabi-v7a;armeabi)';
const LOCALE = 'en_US';
const REQUEST_TIMEOUT = 120000;
const DISPENSER_ATTEMPTS = 4;

const readVarint = (buf, pos) => {
    let result = 0;
    let shift = 0;
    let byte;
    do {
        if (pos >= buf.length) {
            throw new Boom('truncated varint', { statusCode: 400 });
        }
        byte = buf[pos++];
        result += (byte & 0x7f) * Math.pow(2, shift);
        shift += 7;
    } while (byte & 0x80);
    return { value: result, pos };
};

export const decodeFields = (buf) => {
    const out = new Map();
    let pos = 0;
    while (pos < buf.length) {
        let key;
        try {
            ({ value: key, pos } = readVarint(buf, pos));
        }
        catch {
            break;
        }
        const field = Math.floor(key / 8);
        const wireType = key & 7;
        let value;
        if (wireType === 0) {
            ({ value, pos } = readVarint(buf, pos));
        }
        else if (wireType === 2) {
            let len;
            ({ value: len, pos } = readVarint(buf, pos));
            if (pos + len > buf.length) {
                break;
            }
            value = buf.slice(pos, pos + len);
            pos += len;
        }
        else if (wireType === 5) {
            value = buf.readUInt32LE(pos);
            pos += 4;
        }
        else if (wireType === 1) {
            value = buf.slice(pos, pos + 8);
            pos += 8;
        }
        else {
            break;
        }
        if (!out.has(field)) {
            out.set(field, []);
        }
        out.get(field).push(value);
    }
    return out;
};

const one = (fields, n) => {
    const v = fields?.get(n);
    return v && v.length ? v[0] : null;
};

const walk = (buf, path) => {
    let cur = buf;
    for (const n of path) {
        const next = one(decodeFields(cur), n);
        if (next === null || !Buffer.isBuffer(next)) {
            return null;
        }
        cur = next;
    }
    return cur;
};

const requestBuffer = async (url, opts = {}, fetchImpl = globalThis.fetch) => {
    const res = await fetchImpl(url, {
        method: opts.method || 'GET',
        headers: opts.headers,
        body: opts.body,
        redirect: 'follow',
        signal: AbortSignal.timeout(opts.timeout || REQUEST_TIMEOUT)
    });
    const body = Buffer.from(await res.arrayBuffer());
    return { status: res.status, body };
};

export const fetchAnonymousAuth = async ({ fetchImpl = globalThis.fetch, retryDelayMs = 2000 } = {}) => {
    const body = JSON.stringify(DEVICE_PROFILE);
    const headers = {
        'Content-Type': 'application/json',
        'User-Agent': AURORA_USER_AGENT,
        'Content-Length': String(Buffer.byteLength(body))
    };
    let res = null;
    let lastErr = null;
    for (let attempt = 1; attempt <= DISPENSER_ATTEMPTS; attempt++) {
        try {
            res = await requestBuffer(AURORA_DISPENSER_URL, { method: 'POST', headers, body }, fetchImpl);
            lastErr = null;
            if (res.status === 200) {
                break;
            }
            const retryable = res.status === 403 || res.status === 408 || res.status === 429 || res.status >= 500;
            if (!retryable || attempt === DISPENSER_ATTEMPTS) {
                break;
            }
        }
        catch (error) {
            lastErr = error;
            res = null;
            if (attempt === DISPENSER_ATTEMPTS) {
                break;
            }
        }
        if (retryDelayMs > 0) {
            await new Promise(resolve => setTimeout(resolve, retryDelayMs * Math.pow(2, attempt - 1)));
        }
    }
    if (lastErr) {
        throw lastErr;
    }
    if (!res || res.status !== 200) {
        throw new Boom(`Aurora token dispenser answered HTTP ${res?.status ?? 'none'}`, { statusCode: res?.status || 502 });
    }
    const json = JSON.parse(res.body.toString('utf8'));
    if (!json?.authToken) {
        throw new Boom('Aurora token dispenser returned no authToken', { statusCode: 502 });
    }
    const provider = json.deviceInfoProvider || {};
    return {
        authToken: json.authToken,
        gsfId: json.gsfId || '',
        dfeCookie: json.dfeCookie || '',
        checkinConsistencyToken: json.deviceCheckInConsistencyToken || null,
        deviceConfigToken: json.deviceConfigToken || null,
        userAgent: provider.userAgentString || FALLBACK_FINSKY_USER_AGENT,
        mccMnc: provider.mccMnc || null
    };
};

export const buildFdfeHeaders = (auth) => {
    const headers = {
        Authorization: `Bearer ${auth.authToken}`,
        'User-Agent': auth.userAgent,
        'X-DFE-Device-Id': auth.gsfId,
        'Accept-Language': 'en-US',
        'X-DFE-Encoded-Targets': X_DFE_ENCODED_TARGETS,
        'X-DFE-Client-Id': 'am-android-google',
        'X-DFE-Network-Type': '4',
        'X-DFE-Content-Filters': '',
        'X-Limit-Ad-Tracking-Enabled': 'false',
        'X-Ad-Id': '',
        'X-DFE-UserLanguages': LOCALE,
        'X-DFE-Request-Params': 'timeoutMs=4000',
        'X-DFE-Cookie': auth.dfeCookie,
        'X-DFE-No-Prefetch': 'true'
    };
    if (auth.checkinConsistencyToken) headers['X-DFE-Device-Checkin-Consistency-Token'] = auth.checkinConsistencyToken;
    if (auth.deviceConfigToken) headers['X-DFE-Device-Config-Token'] = auth.deviceConfigToken;
    if (auth.mccMnc) headers['X-DFE-MCCMNC'] = auth.mccMnc;
    return headers;
};

const protoGet = async (url, headers, fetchImpl) => {
    const res = await requestBuffer(url, {
        headers: {
            'Content-Type': 'application/x-protobuf',
            Accept: 'application/x-protobuf',
            ...headers
        }
    }, fetchImpl);
    if (res.status !== 200) {
        throw new Boom(`GET ${url} returned HTTP ${res.status}`, { statusCode: res.status });
    }
    return res.body;
};

export const fetchVersion = async (packageName, headers, fetchImpl = globalThis.fetch) => {
    const raw = await protoGet(`${DETAILS_URL}?doc=${encodeURIComponent(packageName)}`, headers, fetchImpl);
    const details = walk(raw, [1, 2, 4, 13, 1]);
    if (!details) {
        throw new Boom(`the Play details response carried no AppDetails for ${packageName}`, { statusCode: 502 });
    }
    const fields = decodeFields(details);
    const code = one(fields, 3);
    const name = one(fields, 4);
    if (code === null) {
        throw new Boom(`the Play details response carried no versionCode for ${packageName}`, { statusCode: 502 });
    }
    return { versionCode: code, versionName: name ? name.toString('utf8') : '' };
};

export const acquire = async (packageName, versionCode, headers, fetchImpl = globalThis.fetch) => {
    const body = `doc=${encodeURIComponent(packageName)}&ot=1&vc=${versionCode}`;
    try {
        await requestBuffer(PURCHASE_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': String(Buffer.byteLength(body)),
                ...headers
            },
            body
        }, fetchImpl);
    }
    catch {
        // The install button is best effort; delivery still works when it fails.
    }
};

export const fetchDelivery = async (packageName, versionCode, headers, fetchImpl = globalThis.fetch) => {
    const raw = await protoGet(`${DELIVERY_URL}?doc=${encodeURIComponent(packageName)}&ot=1&vc=${versionCode}`, headers, fetchImpl);
    const data = walk(raw, [1, 21, 2]);
    if (!data) {
        throw new Boom(`the Play delivery response carried no AppDeliveryData for ${packageName}`, { statusCode: 502 });
    }
    const fields = decodeFields(data);
    const baseUrl = one(fields, 3);
    if (!baseUrl?.length) {
        throw new Boom(`Play issued no download URL for ${packageName}`, { statusCode: 502 });
    }
    const splits = [];
    for (const s of fields.get(15) || []) {
        const sf = decodeFields(s);
        const name = one(sf, 1);
        const url = one(sf, 5);
        if (!url?.length) {
            continue;
        }
        splits.push({
            name: name ? name.toString('utf8') : `split-${splits.length}`,
            url: url.toString('utf8')
        });
    }
    const cookies = {};
    for (const entry of fields.get(4) || []) {
        if (!entry.length || entry[0] !== 0x0a) {
            continue;
        }
        const cf = decodeFields(entry);
        const name = one(cf, 1);
        const value = one(cf, 2);
        if (!name?.length) {
            continue;
        }
        cookies[name.toString('utf8')] = value ? value.toString('utf8') : '';
    }
    return { baseUrl: baseUrl.toString('utf8'), splits, cookies };
};

const downloadUrl = async (url, cookies, fetchImpl) => {
    const headers = {};
    const pairs = Object.keys(cookies || {}).map(k => `${k}=${cookies[k]}`);
    if (pairs.length) {
        headers.Cookie = pairs.join('; ');
    }
    const res = await requestBuffer(url, { headers }, fetchImpl);
    if (res.status < 200 || res.status >= 300) {
        throw new Boom(`APK download failed with HTTP ${res.status}`, { statusCode: res.status });
    }
    return res.body;
};

const ABI_SPLIT_PREFERENCE = ['arm64_v8a', 'armeabi_v7a', 'x86_64', 'x86'];
export const pickAbiSplit = (splits) => {
    const bare = s => String(s.name).replace(/\.apk$/i, '').toLowerCase();
    for (const abi of ABI_SPLIT_PREFERENCE) {
        const hit = (splits || []).find(s => bare(s).endsWith(abi));
        if (hit) {
            return hit;
        }
    }
    return null;
};

export const downloadApk = async (opts = {}) => {
    const packageName = opts.packageName || PERSONAL_PACKAGE;
    const fetchImpl = opts.fetch || globalThis.fetch;
    const auth = await fetchAnonymousAuth({ fetchImpl, retryDelayMs: opts.retryDelayMs });
    const headers = buildFdfeHeaders(auth);
    const version = await fetchVersion(packageName, headers, fetchImpl);
    opts.onProgress?.(`version ${version.versionName} (code ${version.versionCode})`);
    await acquire(packageName, version.versionCode, headers, fetchImpl);
    const delivery = await fetchDelivery(packageName, version.versionCode, headers, fetchImpl);
    let wanted;
    if (opts.allSplits) {
        wanted = delivery.splits;
    }
    else {
        const density = delivery.splits.filter(s => /dpi$/i.test(String(s.name).replace(/\.apk$/i, '')));
        const abi = pickAbiSplit(delivery.splits);
        wanted = abi ? density.concat(abi) : density;
    }
    opts.onProgress?.(`downloading base.apk and ${wanted.length} split(s)`);
    const base = await downloadUrl(delivery.baseUrl, delivery.cookies, fetchImpl);
    const splits = [];
    for (const s of wanted) {
        opts.onProgress?.(`  ${s.name}`);
        splits.push({ name: s.name, data: await downloadUrl(s.url, delivery.cookies, fetchImpl) });
    }
    return {
        packageName,
        versionCode: version.versionCode,
        versionName: version.versionName,
        base,
        splits
    };
};

export const fetchPlayVersion = async (business = false, opts = {}) => {
    const fetchImpl = opts.fetch || globalThis.fetch;
    const packageName = business ? 'com.whatsapp.w4b' : PERSONAL_PACKAGE;
    const auth = await fetchAnonymousAuth({ fetchImpl, retryDelayMs: opts.retryDelayMs });
    const headers = buildFdfeHeaders(auth);
    const version = await fetchVersion(packageName, headers, fetchImpl);
    return version;
};

export const downloadAndroidMaterial = async (opts = {}) => {
    const apk = await downloadApk(opts);
    const material = extractMaterial(apk.base, apk.splits);
    const cert = material.certificates[0];
    return {
        ...material,
        apkVersion: material.apkVersion || apk.versionName,
        apkVersionCode: material.apkVersionCode || apk.versionCode,
        signer: cert ? createHash('sha256').update(cert).digest('hex').slice(0, 16) : null
    };
};

export {
    AURORA_DISPENSER_URL,
    PERSONAL_PACKAGE
};

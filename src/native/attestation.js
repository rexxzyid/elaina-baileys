/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { createCipheriv, createHash, createHmac, randomBytes, randomInt } from 'crypto';
import http from 'http';
import { Curve } from '../crypto/index.js';

/* Device attestation helpers adapted from whalibmob (MIT, Kunboruto20). */
const DEFAULT_PORT = 1119;
const BUSINESS_PORT = 1120;
const REQUEST_TIMEOUT_MS = 15000;
const GS_SERVER_KEY = Buffer.from('8e8c0f74c3ebc5d7a6865c6c3c843856b06121cce8ea774d22fb6f122512302d', 'hex');
const GS_BASE_CODES = [10, 11, 0, 100, 101, 102, 103, 104, 1, 105, 106, 107, 108];
const GP_DEFAULT = 'q19gmaQaITVtyoBCdLsD7CiZKryGA9zltE8yTd30NdI=';
const LH_DEFAULT = 'euEs+17faTS6Mt7WHjzn7spB95xywNpuimy0sWbyuME=';
const GI_ILN = {
    'com.whatsapp': 'i7ls4vAnG2Bvmsp8NDKh7uREGcY4q8Hi4JtdCLix+Cc=',
    'com.whatsapp.w4b': 'Mw3rbAdtB9wUHE6w9vpff27e6I9/ruCa555vkJXh+N4='
};
const GI_LN = createHash('sha256').update('signal_error').digest('base64');
export const EMPTY_ANDROID = { gpia: '', gg: '', gi: '', gp: '', ge: '', ga: '' };
export const EMPTY_IOS = { attestation: '', assertion: '', keyId: '' };
export const EMPTY_BODY = { bodyAttestation: null, authorizationHeader: null };

const sha256 = (buf) => createHash('sha256').update(buf).digest();
const b64urlNoPad = (buf) => Buffer.from(buf).toString('base64url');
const orNull = (v) => (v === '' || v === undefined ? null : v);
const escSlash = (s) => String(s).replace(/\//g, '\\/');

export const generateGeToken = () => encodeURIComponent('{"sb":false,"sv":false}');

export const buildGaInner = (authKeyRaw, escapeBi = true) => {
    const aesKey = sha256(Buffer.from(authKeyRaw.toString('base64'), 'utf8'));
    const plaintext = Buffer.from(randomBytes(32).toString('base64'), 'utf8');
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', aesKey, iv);
    const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const raw = Buffer.concat([iv, ct]).toString('base64');
    const bi = escapeBi ? escSlash(raw) : raw;
    const ai = 600 + randomInt(28800);
    const ap = ai + 3600 + randomInt(864000);
    const ae = Math.max(1, ai - (30 + randomInt(1771)));
    return `{"bi":"${bi}","ap":${ap},"ai":${ai},"mp":false,"ae":${ae},"mu":false}`;
};

export const generateGaToken = (authKeyRaw) => encodeURIComponent(buildGaInner(authKeyRaw));

export const generateGsToken = () => {
    const nowMs = Date.now();
    const sec = Math.floor(nowMs / 1000);
    const usec = (nowMs % 1000) * 1000;
    const base = ((sec ^ usec) & 0xefff) + 0x1000;
    const statFields = GS_BASE_CODES.map((c, i) => {
        const code = i === 2 ? c : c + 1000;
        return (code ^ (base + i * 7)) | 0;
    });
    const randRaw = randomBytes(4).readUInt32BE(0) >>> 1;
    const rand = (randRaw ^ (base + 91)) | 0;
    const millis = BigInt(nowMs);
    const millisLo = Number(BigInt.asUintN(32, millis));
    const millisHi = Number(millis >> 32n);
    const millisLoField = (millisLo ^ ((base + 98) | 0)) | 0;
    const millisHiField = (millisHi ^ ((base + 105) | 0)) | 0;
    const preparedField = (4242 ^ ((base + 112) | 0)) | 0;
    const csv = [1, ...statFields, base >>> 0, rand, millisLoField, millisHiField, preparedField].join(',');
    const eph = Curve.generateKeyPair();
    const shared = Curve.sharedKey(eph.private, GS_SERVER_KEY);
    const iv = Buffer.alloc(12);
    const cipher = createCipheriv('aes-256-gcm', shared, iv);
    const ct = Buffer.concat([cipher.update(csv, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const envelope = Buffer.concat([Buffer.from(eph.public), ct, tag]).toString('base64')
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return encodeURIComponent(`{"em":"${envelope}"}`);
};

export const integrityEnvelope = (authKeyRaw, json) => {
    const aesKey = sha256(Buffer.from(authKeyRaw.toString('base64'), 'utf8'));
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', aesKey, iv);
    const ct = Buffer.concat([cipher.update(Buffer.from(json, 'utf8')), cipher.final()]);
    return encodeURIComponent(Buffer.concat([iv, ct]).toString('base64'));
};

export const generateGgToken = (authKeyRaw, icCode, itToken) =>
    integrityEnvelope(authKeyRaw, `{"_ic":${icCode},"_it":"${escSlash(itToken)}"}`);

export const generateGpiaToken = (authKeyRaw, material, install, code, token) => {
    if (!material || material.apkSize == null || !material.apkSha256Full ||
        !material.apkSha256First10M || !material.certificates?.length ||
        !install?.sourceDir) {
        return null;
    }
    const pkg = material.packageName || 'com.whatsapp';
    const b64 = (buf) => escSlash(buf.toString('base64'));
    const certSha1 = createHash('sha1').update(material.certificates[0]).digest();
    const json = '{' +
        `"sizeInBytes":"${material.apkSize}",` +
        `"packageName":"${escSlash(pkg)}",` +
        `"p":"${escSlash(install.sourceDir)}",` +
        `"cert":"${b64(certSha1)}",` +
        `"sha256":"${b64(material.apkSha256Full)}",` +
        `"shatr":"${b64(material.apkSha256First10M)}",` +
        `"code":${Number(code)},` +
        `"token":"${escSlash(token)}"` +
        '}';
    return integrityEnvelope(authKeyRaw, json);
};

export const gpHashValue = (material) => material?.gpHash ||
    (process.env.WA_GP_HASH && process.env.WA_GP_HASH.trim()) || GP_DEFAULT;

export const generateGpToken = (material) => encodeURIComponent(gpHashValue(material));

export const lhHashValue = (material) => {
    if (material?.nativeLibSha256) {
        return Buffer.isBuffer(material.nativeLibSha256)
            ? material.nativeLibSha256.toString('base64')
            : material.nativeLibSha256;
    }
    return (process.env.WA_LH_HASH && process.env.WA_LH_HASH.trim()) || LH_DEFAULT;
};

export const generateGiToken = (authKeyRaw, material, install) => {
    if (!material || !material.classesDexSha256 || material.apkSize == null ||
        !material.apkSha256Full || !material.apkSha256First10M ||
        !material.certificates?.length || !install?.did || !install?.sourceDir) {
        return null;
    }
    const pkg = material.packageName || 'com.whatsapp';
    const iln = GI_ILN[pkg];
    if (!iln) {
        return null;
    }
    const b64 = (buf) => escSlash(buf.toString('base64'));
    const certSha1 = createHash('sha1').update(material.certificates[0]).digest();
    const json = '{' +
        `"_dh":"${b64(material.classesDexSha256)}",` +
        `"_iln":"${escSlash(iln)}",` +
        `"_isb":"${material.apkSize}",` +
        `"_ip":"${escSlash(pkg)}",` +
        `"did":"${escSlash(install.did)}",` +
        `"_p":"${escSlash(install.sourceDir)}",` +
        `"_ln":"${escSlash(GI_LN)}",` +
        `"_ist":"${b64(material.apkSha256First10M)}",` +
        `"_icr":"${b64(certSha1)}",` +
        `"_is":"${b64(material.apkSha256Full)}"` +
        '}';
    return integrityEnvelope(authKeyRaw, json);
};

const encryptMailboxBlob = (authKeyRaw, json) => {
    const aesKey = sha256(Buffer.from(authKeyRaw.toString('base64'), 'utf8'));
    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-cbc', aesKey, iv);
    const ct = Buffer.concat([cipher.update(Buffer.from(json, 'utf8')), cipher.final()]);
    return Buffer.concat([iv, ct]).toString('base64');
};

export const generateIntegrityPayload = ({ material, aid, serverNonce, authKeyRaw } = {}) => {
    const key = Buffer.isBuffer(authKeyRaw) && authKeyRaw.length === 32 ? authKeyRaw : null;
    if (!key || !aid || !serverNonce) {
        return null;
    }
    if (!material || !material.classesDexSha256 || material.apkSize == null ||
        !material.apkSha256Full || !material.certificates?.length) {
        return null;
    }
    const pkg = material.packageName || 'com.whatsapp';
    const iln = GI_ILN[pkg];
    if (!iln) {
        return null;
    }
    const b64 = (buf) => escSlash(buf.toString('base64'));
    const certSha1 = createHash('sha1').update(material.certificates[0]).digest();
    const json = '{' +
        `"aid":"${escSlash(aid)}",` +
        `"_dh":"${b64(material.classesDexSha256)}",` +
        `"_lh":"${escSlash(lhHashValue(material))}",` +
        `"_iln":"${escSlash(iln)}",` +
        `"_ln":"${escSlash(GI_LN)}",` +
        '"_ge":{"sb":false,"sv":false},' +
        `"_gp":"${escSlash(gpHashValue(material))}",` +
        `"_ga":${buildGaInner(key, false)},` +
        `"_ip":"${escSlash(pkg)}",` +
        `"_isb":"${material.apkSize}",` +
        `"_n":"${escSlash(serverNonce)}",` +
        `"_icr":"${b64(certSha1)}",` +
        `"_is":"${b64(material.apkSha256Full)}"` +
        '}';
    return encryptMailboxBlob(key, json);
};

export const generateGpiaJws = ({ material, token, serverNonce, authKeyRaw, code = 0, retries = 0 } = {}) => {
    const key = Buffer.isBuffer(authKeyRaw) && authKeyRaw.length === 32 ? authKeyRaw : null;
    if (!key || !serverNonce || !token || token === 'undefined' || !material?.apkSha256Full) {
        return null;
    }
    const pkg = material.packageName || 'com.whatsapp';
    const json = '{' +
        `"retries":${Number(retries)},` +
        `"code":${Number(code)},` +
        `"packageName":"${escSlash(pkg)}",` +
        `"sha256":"${escSlash(material.apkSha256Full.toString('base64'))}",` +
        `"token":"${escSlash(token)}",` +
        `"nonce":"${escSlash(serverNonce)}"` +
        '}';
    return encryptMailboxBlob(key, json);
};

const fridaHost = () => process.env.WA_FRIDA_HOST || null;
const fridaPort = (device) => parseInt(process.env.WA_FRIDA_PORT, 10) ||
    (device?.business ? BUSINESS_PORT : DEFAULT_PORT);
export const isAttestationEnabled = () => Boolean(fridaHost());

const fridaGet = (pathname, query, device) => new Promise(resolve => {
    const host = fridaHost();
    if (!host) {
        return resolve(null);
    }
    const qs = query
        ? '?' + Object.keys(query)
            .filter(k => query[k] != null)
            .map(k => `${k}=${encodeURIComponent(query[k])}`)
            .join('&')
        : '';
    const req = http.request({
        host,
        port: fridaPort(device),
        path: pathname + qs,
        method: 'GET',
        timeout: REQUEST_TIMEOUT_MS
    }, res => {
        const chunks = [];
        res.on('data', d => chunks.push(d));
        res.on('end', () => {
            try {
                resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            }
            catch {
                resolve(null);
            }
        });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => {
        req.destroy();
        resolve(null);
    });
    req.end();
});

const androidIntegrity = async (nonceB64, device) => {
    if (!isAttestationEnabled()) {
        return { ...EMPTY_ANDROID };
    }
    const res = await fridaGet('/integrity', { authKey: nonceB64 }, device);
    if (!res?.token) {
        return { ...EMPTY_ANDROID };
    }
    return { gpia: res.token, gg: '', gi: '', gp: '', ge: '', ga: '' };
};

export const fetchGpiaJwsToken = async (serverNonce, device) => {
    if (!isAttestationEnabled()) {
        return null;
    }
    const res = await fridaGet('/jws', { nonce: serverNonce }, device);
    if (!res?.token) {
        return null;
    }
    return {
        token: res.token,
        code: res.code ?? 0,
        retries: res.retries ?? 0
    };
};

const androidAttestBody = async (encB64, authKeyB64, device) => {
    if (!isAttestationEnabled()) {
        return { ...EMPTY_BODY };
    }
    const encParam = Buffer.from(encB64, 'utf8').toString('base64');
    const res = await fridaGet('/cert', { authKey: authKeyB64, enc: encParam }, device);
    if (!res?.signature || !res?.certificate) {
        return { ...EMPTY_BODY };
    }
    return { bodyAttestation: res.signature, authorizationHeader: res.certificate };
};

export const androidInfo = async (device) => isAttestationEnabled() ? fridaGet('/info', null, device) : null;

const iosAppAttest = async (noisePubB64, device) => {
    if (!isAttestationEnabled()) {
        return { ...EMPTY_IOS };
    }
    const res = await fridaGet('/integrity', { authKey: noisePubB64 }, device);
    if (!res?.attestation || !res?.assertion) {
        return { ...EMPTY_IOS };
    }
    return {
        attestation: res.attestation,
        assertion: res.assertion,
        keyId: res.keyId || ''
    };
};

export const attestationFields = async (device, nonceB64, opts = {}) => {
    const pushToken = orNull(opts.pushToken);
    if (device?.os === 'android') {
        const a = await androidIntegrity(nonceB64 || '', device);
        const gs = generateGsToken();
        const ge = generateGeToken();
        const authKeyRaw = Buffer.isBuffer(opts.authKeyRaw) && opts.authKeyRaw.length === 32
            ? opts.authKeyRaw
            : randomBytes(32);
        const ga = opts.ga || generateGaToken(authKeyRaw);
        const code = a.gpia ? 0 : 1003;
        const token = a.gpia ? a.gpia : 'undefined';
        const gg = generateGgToken(authKeyRaw, code, token);
        const gpia = generateGpiaToken(authKeyRaw, opts.apkMaterial || null, opts.install || null, code, token);
        const gp = generateGpToken(opts.apkMaterial || null);
        const gi = opts.gi || generateGiToken(authKeyRaw, opts.apkMaterial || null, opts.install || null);
        return [
            'gpia', orNull(gpia),
            '_gg', gg,
            '_gi', gi,
            '_gp', gp,
            '_ge', ge,
            '_ga', ga,
            '_gs', gs,
            'push_token', pushToken
        ];
    }
    return ['push_token', pushToken];
};

export const iosAssertionParam = (assertion) => {
    const json = `{"assertion":"${escSlash(assertion)}"}`;
    return Buffer.from(json, 'utf8').toString('base64url');
};

export const attestBody = async (encB64, device, keys = {}) => {
    if (device?.os === 'android') {
        return androidAttestBody(encB64, keys.noisePubB64 || '', device);
    }
    const data = await iosAppAttest(keys.noisePubB64 || '', device);
    if (!data.attestation || !data.assertion || !data.keyId) {
        return { ...EMPTY_BODY };
    }
    return {
        bodyAttestation: iosAssertionParam(data.assertion),
        authorizationHeader: `${data.attestation}|${data.keyId}`
    };
};

export const toHex = (buf) => Buffer.from(buf).toString('hex');
export { b64urlNoPad, randomBytes };

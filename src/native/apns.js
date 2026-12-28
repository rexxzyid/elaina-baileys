/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { createPrivateKey, createSign, generateKeyPairSync, randomUUID, sign } from 'crypto';
import https from 'https';
import * as plist from './plist.js';
import { FAIRPLAY_CERT_CHAIN, FAIRPLAY_PRIVATE_KEY_PKCS1 } from './apns-fairplay-data.js';
import { ApnsCourierConnection, extractRegCode } from './apns-courier.js';

/* Apple Push Notification registration adapted from whalibmob (MIT, Kunboruto20). */
export const APNS_CONFIG = {
    personal: { topics: ['net.whatsapp.WhatsApp', 'net.whatsapp.WhatsApp.voip'] },
    business: { topics: ['net.whatsapp.WhatsAppSMB', 'net.whatsapp.WhatsAppSMB.voip'] }
};
const ACTIVATION_URL = 'https://albert.apple.com/WebObjects/ALUnbrick.woa/wa/deviceActivation';
const HTTP_TIMEOUT_MS = 30000;
const RSA_KEY_BITS = 2048;

const derLength = (n) => {
    if (n < 0x80) return Buffer.from([n]);
    const bytes = [];
    for (let v = n; v > 0; v >>>= 8) bytes.unshift(v & 0xff);
    return Buffer.from([0x80 | bytes.length, ...bytes]);
};
const der = (tag, payload) => Buffer.concat([Buffer.from([tag]), derLength(payload.length), payload]);
const DER_SEQUENCE = 0x30;
const DER_SET = 0x31;
const DER_INTEGER = 0x02;
const DER_BIT_STRING = 0x03;
const DER_OID = 0x06;
const DER_PRINTABLE_STRING = 0x13;
const ALGORITHM_SHA256_WITH_RSA = Buffer.from([
    0x30, 0x0d,
    0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b,
    0x05, 0x00
]);
const EMPTY_ATTRIBUTES = Buffer.from([0xa0, 0x00]);
const SUBJECT_OIDS = {
    CN: Buffer.from([0x55, 0x04, 0x03]),
    OU: Buffer.from([0x55, 0x04, 0x0b]),
    O: Buffer.from([0x55, 0x04, 0x0a]),
    L: Buffer.from([0x55, 0x04, 0x07]),
    ST: Buffer.from([0x55, 0x04, 0x08]),
    C: Buffer.from([0x55, 0x04, 0x06])
};

const encodeName = (pairs) => {
    const rdns = pairs.map(([type, value]) => der(DER_SET, der(DER_SEQUENCE, Buffer.concat([
        der(DER_OID, SUBJECT_OIDS[type]),
        der(DER_PRINTABLE_STRING, Buffer.from(value, 'ascii'))
    ]))));
    return der(DER_SEQUENCE, Buffer.concat(rdns));
};
const toPem = (label, body) => {
    const lines = body.toString('base64').match(/.{1,64}/g) || [''];
    return Buffer.from(`-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`, 'utf8');
};

export const generateCsr = (keyPair) => {
    const subject = encodeName([
        ['CN', randomUUID().toUpperCase()],
        ['OU', 'iPhone'],
        ['O', 'Apple Inc.'],
        ['L', 'Cupertino'],
        ['ST', 'CA'],
        ['C', 'US']
    ]);
    const requestInfo = der(DER_SEQUENCE, Buffer.concat([
        der(DER_INTEGER, Buffer.from([0x00])),
        subject,
        keyPair.publicKeyDer,
        EMPTY_ATTRIBUTES
    ]));
    const signature = sign('sha256', requestInfo, keyPair.privateKey);
    const request = der(DER_SEQUENCE, Buffer.concat([
        requestInfo,
        ALGORITHM_SHA256_WITH_RSA,
        der(DER_BIT_STRING, Buffer.concat([Buffer.from([0x00]), signature]))
    ]));
    return toPem('CERTIFICATE REQUEST', request);
};

export const newKeyPair = () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: RSA_KEY_BITS });
    return {
        privateKey,
        publicKey,
        privateKeyDer: privateKey.export({ type: 'pkcs8', format: 'der' }),
        publicKeyDer: publicKey.export({ type: 'spki', format: 'der' })
    };
};

export const buildActivationInfo = (csr) => plist.writeXml({
    ActivationRandomness: randomUUID(),
    ActivationState: 'Unactivated',
    BuildVersion: '10.6.4',
    DeviceCertRequest: csr,
    DeviceClass: 'Windows',
    ProductType: 'windows1,1',
    ProductVersion: '10.6.4',
    SerialNumber: 'WindowSerial',
    UniqueDeviceID: randomUUID()
});

export const buildActivationBody = (activationInfo) => {
    const key = createPrivateKey({ key: FAIRPLAY_PRIVATE_KEY_PKCS1, format: 'der', type: 'pkcs1' });
    return plist.writeXml({
        ActivationInfoComplete: true,
        ActivationInfoXML: activationInfo,
        FairPlayCertChain: FAIRPLAY_CERT_CHAIN,
        FairPlaySignature: sign('sha1', activationInfo, key)
    });
};

const httpPost = (url, body, headers) => new Promise((resolve, reject) => {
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
        res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks) }));
        res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(HTTP_TIMEOUT_MS, () => req.destroy(new Boom('timed out', { statusCode: 408 })));
    req.write(body);
    req.end();
});

const PROTOCOL_BLOCK = /<Protocol>([\s\S]+?)<\/Protocol>/;
export const parseActivationResponse = (responseBody) => {
    const text = Buffer.isBuffer(responseBody) ? responseBody.toString('utf8') : String(responseBody);
    const match = PROTOCOL_BLOCK.exec(text);
    if (!match) throw new Boom('activation response carried no <Protocol> block', { statusCode: 502 });
    const record = plist.parse(Buffer.from(match[1], 'utf8'));
    const certificate = record?.['device-activation']?.['activation-record']?.DeviceCertificate;
    if (!Buffer.isBuffer(certificate) || certificate.length === 0) {
        throw new Boom('activation record carried no DeviceCertificate', { statusCode: 502 });
    }
    return certificate;
};

export const activate = async () => {
    const keyPair = newKeyPair();
    const activationInfo = buildActivationInfo(generateCsr(keyPair));
    const body = Buffer.from('device=Windows&activation-info=' + encodeURIComponent(buildActivationBody(activationInfo).toString('utf8')), 'utf8');
    const res = await httpPost(ACTIVATION_URL, body, {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'iTunes/10.6.4 (Windows; Microsoft Windows 7 x64 Business Edition (Build 7601)) AppleWebKit/534.54.16',
        Accept: '*/*'
    });
    if (res.status < 200 || res.status >= 300) {
        throw new Boom(`activation HTTP ${res.status}`, { statusCode: res.status });
    }
    return {
        privateKeyDer: keyPair.privateKeyDer,
        publicKeyDer: keyPair.publicKeyDer,
        deviceCertificate: parseActivationResponse(res.body)
    };
};

export const encodeSession = (session) => ({
    privateKeyDer: session.privateKeyDer.toString('base64'),
    publicKeyDer: session.publicKeyDer.toString('base64'),
    deviceCertificate: session.deviceCertificate.toString('base64'),
    deviceToken: session.deviceToken ? session.deviceToken.toString('hex') : null
});

export const decodeSession = (saved) => {
    if (!saved?.privateKeyDer || !saved?.publicKeyDer || !saved?.deviceCertificate) return null;
    try {
        return {
            privateKeyDer: Buffer.from(saved.privateKeyDer, 'base64'),
            publicKeyDer: Buffer.from(saved.publicKeyDer, 'base64'),
            deviceCertificate: Buffer.from(saved.deviceCertificate, 'base64'),
            deviceToken: saved.deviceToken ? Buffer.from(saved.deviceToken, 'hex') : null
        };
    }
    catch {
        return null;
    }
};

export const configFor = (device) => device?.business ? APNS_CONFIG.business : APNS_CONFIG.personal;
export const cachedApnsToken = (store, topic) => {
    const saved = store?.apns;
    return saved?.token && saved.topic === topic ? saved.token : null;
};

export const ensureApnsSession = async (store) => {
    const existing = decodeSession(store.apns);
    if (existing) return existing;
    const session = await activate();
    store.apns = { ...store.apns, ...encodeSession(session) };
    return session;
};

export const isApnsEnabled = () => {
    const v = process.env.WA_APNS_PUSH;
    return v === undefined || !(v === '0' || v.toLowerCase() === 'false' || v === 'off');
};

export const getApnsPushToken = async (store, device) => {
    if (!isApnsEnabled() || !store) return null;
    const config = configFor(device);
    const topic = config.topics[0];
    const cached = cachedApnsToken(store, topic);
    if (cached) return cached;
    let connection = null;
    try {
        const session = await ensureApnsSession(store);
        connection = new ApnsCourierConnection(session, { topics: config.topics });
        await connection.connect();
        const token = await connection.requestToken(topic);
        store.apns = {
            ...store.apns,
            deviceToken: connection.deviceToken ? connection.deviceToken.toString('hex') : null,
            token,
            topic
        };
        return token;
    }
    catch {
        return null;
    }
    finally {
        connection?.close();
    }
};

export const receiveApnsCode = async (store, device, opts = {}) => {
    if (!isApnsEnabled() || !store) return null;
    const timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : 180000;
    const config = configFor(device);
    if (!store.apns?.token) {
        await getApnsPushToken(store, device);
    }
    let session;
    try {
        session = await ensureApnsSession(store);
    }
    catch {
        return null;
    }
    if (store.apns?.deviceToken) {
        session.deviceToken = Buffer.from(store.apns.deviceToken, 'hex');
    }
    return new Promise(resolve => {
        let settled = false;
        let connection = null;
        let deadline = null;
        const finish = (code) => {
            if (settled) return;
            settled = true;
            if (deadline) clearTimeout(deadline);
            connection?.close();
            resolve(code);
        };
        deadline = setTimeout(() => finish(null), timeoutMs);
        deadline.unref?.();
        if (opts.signal) {
            if (opts.signal.aborted) return finish(null);
            opts.signal.addEventListener('abort', () => finish(null), { once: true });
        }
        connection = new ApnsCourierConnection(session, {
            topics: config.topics,
            onNotification: packet => {
                const code = extractRegCode(packet);
                if (code) finish(code);
            },
            onLost: () => finish(null)
        });
        connection.connect().then(() => {
            store.apns = {
                ...store.apns,
                deviceToken: connection.deviceToken ? connection.deviceToken.toString('hex') : null
            };
            if (connection.tokenReissued) {
                store.apns = { ...store.apns, token: null, topic: null };
            }
            opts.onReady?.();
        }).catch(() => finish(null));
    });
};

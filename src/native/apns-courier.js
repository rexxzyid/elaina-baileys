/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { createHash, createPrivateKey, randomBytes, sign, X509Certificate } from 'crypto';
import http from 'http';
import https from 'https';
import tls from 'tls';
import * as plist from './plist.js';

/* Apple courier protocol adapted from whalibmob (MIT, Kunboruto20). */
const BAG_HOST = 'init-p01st.push.apple.com';
const BAG_PATH = '/bag';
const COURIER_PORT = 443;
const COURIER_ALPN = 'apns-security-v3';
export const DEFAULT_BAG = { hostCount: 50, hostname: 'courier.push.apple.com' };
const HTTP_TIMEOUT_MS = 15000;
const CONNECT_TIMEOUT_MS = 20000;
const REQUEST_TIMEOUT_MS = 30000;
const KEEP_ALIVE_MS = 30000;
export const TAG = {
    CONNECT: 10,
    CONNECT_RESPONSE: 11,
    FILTER: 12,
    KEEP_ALIVE: 13,
    ACK: 14,
    STATE: 15,
    NOTIFICATION: 17,
    GET_TOKEN: 20,
    TOKEN_RESPONSE: 21,
    READY: 30
};
const F_CONNECT_TOKEN = 0x01;
const F_CONNECT_STATE = 0x02;
const F_CONNECT_CERT = 0x04;
const F_CONNECT_NONCE = 0x08;
const F_CONNECT_SIGNATURE = 0x09;
const F_CONNECT_FLAGS = 0x0a;
const F_READY_STATUS = 0x01;
const F_READY_TOKEN = 0x03;
export const F_NOTIFICATION_TOPIC = 0x02;
export const F_NOTIFICATION_PAYLOAD = 0x03;
export const F_NOTIFICATION_ID = 0x04;
const F_ACK_TOKEN = 0x01;
const F_ACK_ID = 0x02;
const F_ACK_STATUS = 0x08;
const F_GET_TOKEN_TOKEN = 0x01;
const F_GET_TOKEN_TOPIC = 0x02;
const F_GET_TOKEN_PAD = 0x03;
const F_TOKEN_RESPONSE_TOKEN = 0x02;
const F_TOKEN_RESPONSE_TOPIC = 0x03;
const CONNECT_FLAGS = Buffer.from([0x00, 0x00, 0x00, 0x41]);
const CONNECT_STATE = Buffer.from([0x01]);
const NONCE_SIGNATURE_TAG = Buffer.from([0x01, 0x01]);

export const encodeFrame = (tag, fields) => {
    const parts = [];
    let payloadLength = 0;
    for (const [id, value] of fields) {
        if (value == null) continue;
        const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
        const header = Buffer.alloc(3);
        header[0] = id & 0xff;
        header.writeUInt16BE(buf.length, 1);
        parts.push(header, buf);
        payloadLength += 3 + buf.length;
    }
    const head = Buffer.alloc(5);
    head[0] = tag & 0xff;
    head.writeUInt32BE(payloadLength, 1);
    return Buffer.concat([head, ...parts], 5 + payloadLength);
};

export const decodeFields = (payload) => {
    const fields = new Map();
    let offset = 0;
    while (offset + 3 <= payload.length) {
        const id = payload[offset];
        const length = payload.readUInt16BE(offset + 1);
        if (offset + 3 + length > payload.length) break;
        const value = payload.subarray(offset + 3, offset + 3 + length);
        if (fields.has(id)) fields.get(id).push(value);
        else fields.set(id, [value]);
        offset += 3 + length;
    }
    return fields;
};

export const first = (fields, id) => {
    const values = fields.get(id);
    return values?.length ? values[0] : null;
};

const httpGet = (url) => new Promise((resolve, reject) => {
    const u = new URL(url);
    const isTls = u.protocol === 'https:';
    const transport = isTls ? https : http;
    const req = transport.request({
        hostname: u.hostname,
        port: u.port || (isTls ? 443 : 80),
        path: u.pathname + u.search,
        method: 'GET',
        headers: { 'User-Agent': 'com.apple.ist.ds.appleconnect.web/1.0' }
    }, res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks) }));
        res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(HTTP_TIMEOUT_MS, () => req.destroy(new Boom('timed out', { statusCode: 408 })));
    req.end();
});

export const parseBag = (body) => {
    const outer = plist.parse(body);
    const inner = plist.parse(outer.bag);
    const hostCount = Number(inner.APNSCourierHostcount);
    const hostname = String(inner.APNSCourierHostname || '');
    if (!hostname || !Number.isFinite(hostCount) || hostCount < 1) {
        throw new Boom('bag has no courier pool', { statusCode: 502 });
    }
    return { hostCount, hostname };
};

export const bagUrls = () => [`http://${BAG_HOST}${BAG_PATH}`, `https://${BAG_HOST}${BAG_PATH}`];

export const fetchBag = async () => {
    for (const url of bagUrls()) {
        try {
            const res = await httpGet(url);
            if (res.status < 200 || res.status >= 300) continue;
            return parseBag(res.body);
        }
        catch {
            // try next url
        }
    }
    return { ...DEFAULT_BAG };
};

export const topicHash = (topic) => createHash('sha1').update(String(topic), 'utf8').digest();

export const createNonce = () => {
    const nonce = Buffer.alloc(17);
    nonce.writeBigUInt64BE(BigInt(Date.now()), 1);
    randomBytes(8).copy(nonce, 9);
    return nonce;
};

export const signNonce = (privateKeyDer, nonce) => {
    const key = createPrivateKey({ key: privateKeyDer, format: 'der', type: 'pkcs8' });
    return Buffer.concat([NONCE_SIGNATURE_TAG, sign('sha1', nonce, key)]);
};

export const certificateDer = (certificate) => new X509Certificate(certificate).raw;

const issuerValues = (issuer, field) => {
    if (!issuer || issuer[field] == null) return [];
    return [].concat(issuer[field]).map(String);
};
export const isApplePeer = (issuer) => issuerValues(issuer, 'O').includes('Apple Inc.');
export const describeIssuer = (issuer) => {
    const name = issuerValues(issuer, 'CN')[0] || issuerValues(issuer, 'O')[0];
    return name ? `"${name}"` : 'an unnamed issuer';
};

export class ApnsCourierConnection {
    constructor(session, opts = {}) {
        this.session = session;
        this.topics = Array.isArray(opts.topics) ? opts.topics.slice() : [];
        this.onNotification = typeof opts.onNotification === 'function' ? opts.onNotification : null;
        this.onLost = typeof opts.onLost === 'function' ? opts.onLost : null;
        this.socket = null;
        this.peerIssuer = null;
        this.deviceToken = session.deviceToken || null;
        this.tokenReissued = false;
        this.closed = false;
        this.buffer = Buffer.alloc(0);
        this.pending = [];
        this.keepAliveTimer = null;
    }

    async connect() {
        const bag = await fetchBag();
        const index = 1 + Math.floor(Math.random() * Math.max(1, bag.hostCount - 1));
        const host = `${index}-${bag.hostname}`;
        this.socket = await this._dial(host);
        this.socket.on('data', chunk => this._onData(chunk));
        this.socket.on('error', err => this._fail(err));
        this.socket.on('close', () => this._fail(new Boom('courier connection closed', { statusCode: 428 })));
        try {
            await this._handshake();
            if (this.topics.length) this._sendFilter();
            this._startKeepAlive();
        }
        catch (err) {
            this.close();
            if (this.peerIssuer && !isApplePeer(this.peerIssuer)) {
                err.message += ` (the courier presented a certificate from ${describeIssuer(this.peerIssuer)}, not Apple)`;
            }
            throw err;
        }
        return this;
    }

    _dial(host) {
        return new Promise((resolve, reject) => {
            const socket = tls.connect({
                host,
                port: COURIER_PORT,
                servername: host,
                ALPNProtocols: [COURIER_ALPN],
                rejectUnauthorized: false
            }, () => {
                socket.setTimeout(0);
                socket.setNoDelay(true);
                const certificate = socket.getPeerCertificate() || {};
                this.peerIssuer = certificate.issuer || null;
                resolve(socket);
            });
            socket.setTimeout(CONNECT_TIMEOUT_MS, () => socket.destroy(new Boom('courier connect timed out', { statusCode: 408 })));
            socket.once('error', reject);
        });
    }

    async _handshake() {
        const nonce = createNonce();
        const fields = [
            [F_CONNECT_STATE, CONNECT_STATE],
            [F_CONNECT_FLAGS, CONNECT_FLAGS],
            [F_CONNECT_CERT, certificateDer(this.session.deviceCertificate)],
            [F_CONNECT_NONCE, nonce],
            [F_CONNECT_SIGNATURE, signNonce(this.session.privateKeyDer, nonce)]
        ];
        if (this.deviceToken) fields.unshift([F_CONNECT_TOKEN, this.deviceToken]);
        const ready = await this._exchange(TAG.CONNECT, fields, packet => packet.tag === TAG.READY);
        const status = first(ready.fields, F_READY_STATUS);
        if (!status || status.length === 0 || status[0] !== 0) {
            throw new Boom(`courier refused CONNECT: status=${status?.length ? status[0] : 'none'}`, { statusCode: 502 });
        }
        const token = first(ready.fields, F_READY_TOKEN);
        if (!token) throw new Boom('courier READY carried no device token', { statusCode: 502 });
        this.tokenReissued = Boolean(this.deviceToken && !this.deviceToken.equals(token));
        this.deviceToken = Buffer.from(token);
        this._send(TAG.STATE, [
            [0x01, Buffer.from([0x01])],
            [0x02, Buffer.from([0x7f, 0xff, 0xff, 0xff])]
        ]);
    }

    close() {
        if (this.closed) return;
        this.closed = true;
        if (this.keepAliveTimer) clearInterval(this.keepAliveTimer);
        this.keepAliveTimer = null;
        const socket = this.socket;
        this.socket = null;
        if (socket) {
            try {
                socket.destroy();
            }
            catch {
                // ignore
            }
        }
        this._rejectPending(new Boom('courier closed', { statusCode: 428 }));
    }

    async requestToken(topic) {
        const hash = topicHash(topic);
        const packet = await this._exchange(TAG.GET_TOKEN, [
            [F_GET_TOKEN_TOKEN, this.deviceToken],
            [F_GET_TOKEN_TOPIC, hash],
            [F_GET_TOKEN_PAD, Buffer.from([0x00, 0x00])]
        ], p => p.tag === TAG.TOKEN_RESPONSE &&
            (!first(p.fields, F_TOKEN_RESPONSE_TOPIC) || first(p.fields, F_TOKEN_RESPONSE_TOPIC).equals(hash)));
        const token = first(packet.fields, F_TOKEN_RESPONSE_TOKEN);
        if (!token) throw new Boom('courier TOKEN_RESPONSE carried no token', { statusCode: 502 });
        return token.toString('hex');
    }

    _sendFilter() {
        const fields = [[0x01, this.deviceToken]];
        for (const topic of this.topics) fields.push([0x02, topicHash(topic)]);
        this._send(TAG.FILTER, fields);
    }

    _startKeepAlive() {
        this.keepAliveTimer = setInterval(() => {
            if (!this.closed) {
                try {
                    this._send(TAG.KEEP_ALIVE, []);
                }
                catch {
                    // ignore
                }
            }
        }, KEEP_ALIVE_MS);
        this.keepAliveTimer.unref?.();
    }

    _send(tag, fields) {
        if (!this.socket) throw new Boom('courier is not connected', { statusCode: 428 });
        this.socket.write(encodeFrame(tag, fields));
    }

    _exchange(tag, fields, match) {
        return new Promise((resolve, reject) => {
            const entry = {
                match,
                resolve,
                reject,
                timer: setTimeout(() => {
                    this._drop(entry);
                    reject(new Boom('courier request timed out', { statusCode: 408 }));
                }, REQUEST_TIMEOUT_MS)
            };
            entry.timer.unref?.();
            this.pending.push(entry);
            try {
                this._send(tag, fields);
            }
            catch (err) {
                this._drop(entry);
                clearTimeout(entry.timer);
                reject(err);
            }
        });
    }

    _drop(entry) {
        const index = this.pending.indexOf(entry);
        if (index >= 0) this.pending.splice(index, 1);
    }

    _rejectPending(err) {
        const waiting = this.pending.splice(0, this.pending.length);
        for (const entry of waiting) {
            clearTimeout(entry.timer);
            entry.reject(err);
        }
    }

    _fail(err) {
        if (this.closed) return;
        this.closed = true;
        if (this.keepAliveTimer) clearInterval(this.keepAliveTimer);
        this.keepAliveTimer = null;
        this._rejectPending(err instanceof Error ? err : new Boom(String(err)));
        this.onLost?.(err);
    }

    _onData(chunk) {
        this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
        for (;;) {
            if (this.buffer.length < 5) return;
            const length = this.buffer.readUInt32BE(1);
            if (this.buffer.length < 5 + length) return;
            const tag = this.buffer[0];
            const payload = this.buffer.subarray(5, 5 + length);
            this.buffer = this.buffer.subarray(5 + length);
            this._dispatch({ tag, fields: decodeFields(payload) });
        }
    }

    _dispatch(packet) {
        if (packet.tag === TAG.NOTIFICATION) {
            this._acknowledge(packet);
            this.onNotification?.(packet);
        }
        for (const entry of this.pending) {
            let hit = false;
            try {
                hit = entry.match(packet);
            }
            catch {
                hit = false;
            }
            if (hit) {
                this._drop(entry);
                clearTimeout(entry.timer);
                entry.resolve(packet);
                return;
            }
        }
    }

    _acknowledge(packet) {
        const id = first(packet.fields, F_NOTIFICATION_ID);
        if (!id) return;
        try {
            this._send(TAG.ACK, [
                [F_ACK_TOKEN, this.deviceToken],
                [F_ACK_ID, id],
                [F_ACK_STATUS, Buffer.from([0x00])]
            ]);
        }
        catch {
            // ignore
        }
    }
}

export const extractRegCode = (packet) => {
    const payload = first(packet.fields, F_NOTIFICATION_PAYLOAD);
    if (!payload) return null;
    try {
        const json = JSON.parse(payload.toString('utf8'));
        return json?.regcode ? String(json.regcode) : null;
    }
    catch {
        return null;
    }
};

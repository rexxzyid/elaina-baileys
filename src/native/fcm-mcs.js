/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import tls from 'tls';
import { Boom } from '@hapi/boom';

/* Firebase MCS listener adapted from whalibmob (MIT, Kunboruto20). */
export const MCS_HOST = 'mtalk.google.com';
export const MCS_PORT = 5228;
export const MCS_VERSION = 41;
export const PUSH_CODE_APP_DATA_KEY = 'registration_code';
const TAG_HEARTBEAT_PING = 0;
const TAG_HEARTBEAT_ACK = 1;
const TAG_LOGIN_REQUEST = 2;
const TAG_LOGIN_RESPONSE = 3;
const TAG_CLOSE = 4;
const TAG_IQ_STANZA = 7;
const TAG_DATA_MESSAGE = 8;
const HEARTBEAT_INTERVAL_MS = 10 * 60 * 1000;
const PERSISTENT_ID_BUFFER = 50;

export const encodeVarint = (value) => {
    let v = typeof value === 'bigint' ? value : BigInt(Math.trunc(value));
    if (v < 0n) {
        v += 1n << 64n;
    }
    const out = [];
    do {
        let b = Number(v & 0x7fn);
        v >>= 7n;
        if (v > 0n) {
            b |= 0x80;
        }
        out.push(b);
    } while (v > 0n);
    return Buffer.from(out);
};

const pbTag = (field, wire) => encodeVarint((field << 3) | wire);
const pbInt = (field, n) => Buffer.concat([pbTag(field, 0), encodeVarint(n)]);
const pbBytes = (field, buf) => {
    const b = Buffer.from(buf);
    return Buffer.concat([pbTag(field, 2), encodeVarint(b.length), b]);
};
const pbStr = (field, s) => pbBytes(field, Buffer.from(String(s), 'utf8'));
const pbMsg = (field, buf) => pbBytes(field, buf);

export const pbDecode = (buf) => {
    const out = {};
    let i = 0;
    const put = (f, v) => {
        if (out[f] === undefined) {
            out[f] = v;
        }
        else if (Array.isArray(out[f])) {
            out[f].push(v);
        }
        else {
            out[f] = [out[f], v];
        }
    };
    const varint = () => {
        let r = 0n;
        let s = 0n;
        while (i < buf.length) {
            const b = buf[i++];
            r |= BigInt(b & 0x7f) << s;
            s += 7n;
            if (!(b & 0x80)) {
                break;
            }
        }
        return r;
    };
    while (i < buf.length) {
        const key = Number(varint());
        const field = key >> 3;
        const wire = key & 7;
        if (wire === 0) {
            put(field, varint());
        }
        else if (wire === 2) {
            const n = Number(varint());
            put(field, buf.slice(i, i + n));
            i += n;
        }
        else if (wire === 1) {
            i += 8;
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

export const buildLoginRequest = (session) => {
    const androidId = String(session.androidId);
    const setting = Buffer.concat([pbStr(1, 'new_vc'), pbStr(2, '1')]);
    const parts = [
        pbStr(1, 'android-30'),
        pbStr(2, 'mcs.android.com'),
        pbStr(3, androidId),
        pbStr(4, androidId),
        pbStr(5, String(session.securityToken)),
        pbStr(6, 'android-' + BigInt(androidId).toString(16)),
        pbMsg(8, setting)
    ];
    for (const pid of session.persistentIds || []) {
        parts.push(pbStr(10, pid));
    }
    parts.push(pbInt(14, 1));
    parts.push(pbInt(16, 2));
    parts.push(pbInt(17, 1));
    return Buffer.concat(parts);
};

export const frame = (tag, payload) => {
    const len = encodeVarint(payload.length);
    return Buffer.concat([Buffer.from([tag]), len, payload]);
};

export const extractCode = (payload, persistentIds) => {
    const stanza = pbDecode(payload);
    const pid = stanza[9];
    if (pid?.length) {
        persistentIds.push(pid.toString('utf8'));
        if (persistentIds.length > PERSISTENT_ID_BUFFER) {
            persistentIds.splice(0, persistentIds.length - PERSISTENT_ID_BUFFER);
        }
    }
    let appData = stanza[7];
    if (!appData) {
        return null;
    }
    if (!Array.isArray(appData)) {
        appData = [appData];
    }
    for (const entry of appData) {
        const kv = pbDecode(entry);
        const key = kv[1] ? kv[1].toString('utf8') : '';
        if (key === PUSH_CODE_APP_DATA_KEY) {
            return kv[2] ? kv[2].toString('utf8') : null;
        }
    }
    return null;
};

export const receiveFcmPushCode = (session, opts = {}) => {
    const timeoutMs = opts.timeoutMs > 0 ? opts.timeoutMs : 180000;
    return new Promise(resolve => {
        if (!session?.androidId || !session?.securityToken) {
            return resolve(null);
        }
        let settled = false;
        let socket = null;
        let heartbeat = null;
        let deadline = null;
        let rx = Buffer.alloc(0);
        let sawVersion = false;
        let loggedIn = false;
        let streamId = 0;
        const persistentIds = Array.isArray(session.persistentIds) ? session.persistentIds : [];
        const finish = (code) => {
            if (settled) {
                return;
            }
            settled = true;
            if (heartbeat) clearInterval(heartbeat);
            if (deadline) clearTimeout(deadline);
            try {
                socket?.destroy();
            }
            catch {
                // ignore
            }
            resolve(code);
        };
        deadline = setTimeout(() => finish(null), timeoutMs);
        deadline.unref?.();
        if (opts.signal) {
            if (opts.signal.aborted) {
                return finish(null);
            }
            opts.signal.addEventListener('abort', () => finish(null), { once: true });
        }
        const write = (tag, payload) => {
            try {
                socket.write(frame(tag, payload));
            }
            catch {
                finish(null);
            }
        };
        const handleFrame = (tag, payload) => {
            if (!loggedIn) {
                if (tag !== TAG_LOGIN_RESPONSE) {
                    finish(null);
                    return;
                }
                const resp = pbDecode(payload);
                if (resp[3]) {
                    finish(null);
                    return;
                }
                loggedIn = true;
                streamId = 1;
                heartbeat = setInterval(() => write(TAG_HEARTBEAT_PING, pbInt(2, streamId)), HEARTBEAT_INTERVAL_MS);
                heartbeat.unref?.();
                opts.onReady?.();
                return;
            }
            streamId++;
            switch (tag) {
                case TAG_DATA_MESSAGE: {
                    const code = extractCode(payload, persistentIds);
                    if (code) {
                        finish(code);
                    }
                    break;
                }
                case TAG_HEARTBEAT_PING:
                    write(TAG_HEARTBEAT_ACK, pbInt(2, streamId));
                    break;
                case TAG_HEARTBEAT_ACK:
                case TAG_IQ_STANZA:
                    break;
                case TAG_CLOSE:
                    finish(null);
                    break;
                default:
                    break;
            }
        };
        socket = tls.connect({
            host: MCS_HOST,
            port: MCS_PORT,
            servername: MCS_HOST
        }, () => {
            try {
                socket.write(Buffer.from([MCS_VERSION]));
                socket.write(frame(TAG_LOGIN_REQUEST, buildLoginRequest({
                    androidId: session.androidId,
                    securityToken: session.securityToken,
                    persistentIds
                })));
            }
            catch {
                finish(null);
            }
        });
        socket.setNoDelay(true);
        socket.on('data', chunk => {
            rx = Buffer.concat([rx, chunk]);
            if (!sawVersion) {
                if (rx.length < 1) {
                    return;
                }
                rx = rx.slice(1);
                sawVersion = true;
            }
            for (;;) {
                if (rx.length < 1) {
                    return;
                }
                const tag = rx[0];
                let len = 0;
                let shift = 0n;
                let p = 1;
                let complete = false;
                for (; p < rx.length && p <= 10; p++) {
                    const b = rx[p];
                    len |= (b & 0x7f) << Number(shift);
                    shift += 7n;
                    if (!(b & 0x80)) {
                        p++;
                        complete = true;
                        break;
                    }
                }
                if (!complete || rx.length < p + len) {
                    return;
                }
                const payload = rx.slice(p, p + len);
                rx = rx.slice(p + len);
                handleFrame(tag, payload);
                if (settled) {
                    return;
                }
            }
        });
        socket.on('error', () => finish(null));
        socket.on('close', () => {
            if (!settled) {
                finish(null);
            }
        });
    });
};

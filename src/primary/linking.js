/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { proto } from '../../WAProto/index.js';
import { derivePairingCodeKey, Curve } from '../crypto/index.js';
import { getBinaryNodeChild, getBinaryNodeChildBuffer } from '../WABinary/index.js';
import { bytesToCrockford } from '../internal/generics.js';

/* Primary-role companion approval adapted from whalibmob (MIT, Kunboruto20). */
export const LINK_NOTIFICATION_TTL_MS = 180000;
const CODE_RE = /^[123456789ABCDEFGHJKLMNPQRSTVWXYZ]{8}$/;

const failure = (code, detail = code) => {
    const err = new Boom(detail, { statusCode: 400 });
    err.code = code;
    return err;
};

const sha256 = (buf) => createHash('sha256').update(buf).digest();
const hkdf = (input, salt, info, length) => Buffer.from(hkdfSync('sha256', input, salt, Buffer.from(info, 'utf8'), length));
const stripPrefix = (buf) => {
    const value = Buffer.from(buf || []);
    return value.length === 33 && value[0] === 5 ? value.subarray(1) : value;
};
const normalizeCode = (code) => {
    const value = String(code || '').toUpperCase().replace(/-/g, '');
    if (!CODE_RE.test(value)) throw failure('PRIMARY_LINK_CODE_INVALID', 'pairing code must be 8 characters');
    return value;
};

const wrapWithCode = async (code, key32) => {
    const salt = randomBytes(32);
    const iv = randomBytes(16);
    const key = await derivePairingCodeKey(code, salt);
    const cipher = createCipheriv('aes-256-ctr', key, iv);
    const ciphered = Buffer.concat([cipher.update(stripPrefix(key32)), cipher.final()]);
    return Buffer.concat([salt, iv, ciphered]);
};

const unwrapWithCode = async (wrapped, code) => {
    const buf = Buffer.from(wrapped);
    if (buf.length < 80) throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', 'wrapped ephemeral key too short');
    const salt = buf.subarray(0, 32);
    const iv = buf.subarray(32, 48);
    const payload = buf.subarray(48, 80);
    const key = await derivePairingCodeKey(code, salt);
    const decipher = createDecipheriv('aes-256-ctr', key, iv);
    return Buffer.concat([decipher.update(payload), decipher.final()]);
};

export const parseCompanionQr = (input) => {
    if (typeof input !== 'string' || input.length > 4096) throw failure('PRIMARY_LINK_QR_INVALID');
    let raw = input.trim();
    if (/^https?:\/\//i.test(raw)) {
        let url;
        try {
            url = new URL(raw);
        }
        catch {
            throw failure('PRIMARY_LINK_QR_INVALID');
        }
        if (url.hostname !== 'wa.me' || url.pathname !== '/settings/linked_devices' || url.hash.length <= 1) {
            throw failure('PRIMARY_LINK_QR_INVALID');
        }
        raw = url.hash.slice(1);
    }
    const parts = raw.split(',');
    if (parts.length !== 4 && parts.length !== 5) throw failure('PRIMARY_LINK_QR_INVALID');
    const ref = Buffer.from(parts[0], 'utf8');
    if (!ref.length || ref.length > 256) throw failure('PRIMARY_LINK_QR_INVALID');
    const key = (text) => {
        if (!/^[A-Za-z0-9+/]{43}=?$/.test(text)) throw failure('PRIMARY_LINK_QR_INVALID');
        const value = Buffer.from(text, 'base64');
        if (value.length !== 32) throw failure('PRIMARY_LINK_QR_INVALID');
        return value;
    };
    const platformId = parts.length === 5 && parts[4] !== '' ? Number(parts[4]) : null;
    return {
        ref,
        noise: key(parts[1]),
        peer: key(parts[2]),
        secret: key(parts[3]),
        platformId
    };
};

export class PrimaryLinking {
    constructor(options) {
        this.sendIq = options.sendIq;
        if (typeof this.sendIq !== 'function') throw failure('PRIMARY_LINK_TRANSPORT_REQUIRED');
        this.emit = typeof options.emit === 'function' ? options.emit : () => {};
        this.identity = options.identity;
        if (!this.identity?.private || !this.identity?.public) throw failure('PRIMARY_LINK_IDENTITY_REQUIRED');
        this.ownPhone = options.ownPhone;
        this.ownLid = options.ownLid || null;
        this.journalPath = options.journalPath || null;
        this.timeoutMs = options.timeoutMs ?? 60000;
        this.journal = this._loadJournal();
        this.finishWaiter = null;
        this.activeInvitation = null;
    }

    _emptyJournal() {
        return { pending: [], usedCodes: [], adv: null, transaction: null, linked: [] };
    }

    _loadJournal() {
        if (!this.journalPath) return this._emptyJournal();
        try {
            const parsed = JSON.parse(fs.readFileSync(this.journalPath, 'utf8'));
            return { ...this._emptyJournal(), ...parsed };
        }
        catch (error) {
            if (error?.code !== 'ENOENT') throw error;
            return this._emptyJournal();
        }
    }

    _saveJournal() {
        if (!this.journalPath) return;
        fs.mkdirSync(path.dirname(this.journalPath), { recursive: true, mode: 0o600 });
        const tmp = `${this.journalPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(this.journal), { mode: 0o600 });
        fs.renameSync(tmp, this.journalPath);
    }

    _invitationId(ref, noise, wrapped) {
        return createHash('sha256').update(Buffer.concat([ref, noise, wrapped])).digest('hex');
    }

    _prunePending() {
        const now = Date.now();
        this.journal.pending = this.journal.pending.filter(p => now - p.receivedAt < LINK_NOTIFICATION_TTL_MS);
    }

    pendingInvitations() {
        this._prunePending();
        return this.journal.pending.map(p => ({
            id: p.id,
            expiresAt: p.receivedAt + LINK_NOTIFICATION_TTL_MS,
            companion: createHash('sha256').update(Buffer.from(p.noise, 'base64')).digest('hex').slice(0, 8)
        }));
    }

    handleNotification(node) {
        const reg = getBinaryNodeChild(node, 'link_code_companion_reg');
        if (!reg) return false;
        const stage = reg.attrs?.stage;
        if (stage === 'companion_hello') {
            const ref = getBinaryNodeChildBuffer(reg, 'link_code_pairing_ref');
            const noise = getBinaryNodeChildBuffer(reg, 'companion_server_auth_key_pub');
            const wrapped = getBinaryNodeChildBuffer(reg, 'link_code_pairing_wrapped_companion_ephemeral_pub');
            if (!ref?.length || !noise || noise.length !== 32 || !wrapped || wrapped.length < 80) {
                return false;
            }
            const id = this._invitationId(ref, noise, wrapped);
            const now = Date.now();
            this._prunePending();
            this.journal.pending = this.journal.pending.filter(p => p.id !== id);
            this.journal.pending.push({
                id,
                ref: ref.toString('base64'),
                noise: noise.toString('base64'),
                wrapped: wrapped.toString('base64'),
                receivedAt: now
            });
            this.journal.pending = this.journal.pending.slice(-16);
            this._saveJournal();
            this.emit('primary_link_invitation', {
                id,
                expiresAt: now + LINK_NOTIFICATION_TTL_MS,
                companion: createHash('sha256').update(noise).digest('hex').slice(0, 8)
            });
            return true;
        }
        if (stage === 'companion_finish') {
            if (this.finishWaiter) {
                const waiter = this.finishWaiter;
                this.finishWaiter = null;
                waiter.resolve(reg);
                return true;
            }
            return false;
        }
        return false;
    }

    _selectInvitation(invitationId) {
        this._prunePending();
        if (invitationId) {
            const found = this.journal.pending.find(p => p.id === invitationId);
            if (!found) throw failure('PRIMARY_LINK_INVITATION_REQUIRED');
            return found;
        }
        if (this.journal.pending.length === 1) return this.journal.pending[0];
        if (!this.journal.pending.length) throw failure('PRIMARY_LINK_INVITATION_REQUIRED');
        throw failure('PRIMARY_LINK_INVITATION_AMBIGUOUS');
    }

    _stateForNextLink() {
        const now = Math.floor(Date.now() / 1000);
        const prev = this.journal.adv;
        if (!prev) {
            let rawId = 0;
            while (!rawId) rawId = randomBytes(4).readUInt32BE() & 0x7fffffff;
            return { rawId, timestamp: now, currentIndex: 1, validIndexes: [0, 1] };
        }
        const currentIndex = prev.currentIndex + 1;
        return {
            rawId: prev.rawId,
            timestamp: Math.max(now, prev.timestamp + 1),
            currentIndex,
            validIndexes: [...new Set([...prev.validIndexes, currentIndex])].sort((a, b) => a - b)
        };
    }

    _makeAdv(peer, secret, state) {
        const identityPub = stripPrefix(this.identity.public);
        const identityPriv = Buffer.from(this.identity.private);
        const details = proto.ADVDeviceIdentity.encode(proto.ADVDeviceIdentity.fromObject({
            rawId: state.rawId,
            timestamp: state.timestamp,
            keyIndex: state.currentIndex,
            accountType: 0,
            deviceType: 0
        })).finish();
        const accountSignature = Curve.sign(identityPriv, Buffer.concat([Buffer.from([6, 0]), details, peer]));
        const signed = proto.ADVSignedDeviceIdentity.encode(proto.ADVSignedDeviceIdentity.fromObject({
            details,
            accountSignatureKey: identityPub,
            accountSignature
        })).finish();
        const hmac = createHmac('sha256', secret).update(signed).digest();
        const deviceIdentity = proto.ADVSignedDeviceIdentityHMAC.encode(proto.ADVSignedDeviceIdentityHMAC.fromObject({
            details: signed,
            hmac,
            accountType: 0
        })).finish();
        const listDetails = proto.ADVKeyIndexList.encode(proto.ADVKeyIndexList.fromObject({
            rawId: state.rawId,
            timestamp: state.timestamp,
            currentIndex: state.currentIndex,
            validIndexes: state.validIndexes,
            accountType: 0
        })).finish();
        const listSignature = Curve.sign(identityPriv, Buffer.concat([Buffer.from([6, 2]), listDetails]));
        const keyIndexList = proto.ADVSignedKeyIndexList.encode(proto.ADVSignedKeyIndexList.fromObject({
            details: listDetails,
            accountSignature: listSignature
        })).finish();
        return { deviceIdentity, keyIndexList };
    }

    _buildPairNode({ ref, noise, peer, secret, state, method }) {
        const adv = this._makeAdv(peer, secret, state);
        const children = [
            { tag: 'ref', attrs: {}, content: ref },
            { tag: 'pub-key', attrs: {}, content: noise },
            { tag: 'device-identity', attrs: {}, content: adv.deviceIdentity },
            { tag: 'key-index-list', attrs: { ts: String(state.timestamp) }, content: adv.keyIndexList }
        ];
        if (method === 'code') {
            const nonceKey = hkdf(secret, noise, 'Canonical Ent Companion Nonce Encrypt', 32);
            children.push({
                tag: 'pem',
                attrs: { version: '1', algorithm: 'rsa2048' },
                content: [
                    { tag: 'pem', attrs: {}, content: nonceKey },
                    { tag: 'ttl', attrs: { ts_s: '432000' } },
                    { tag: 'key_id', attrs: {}, content: Buffer.from('1') }
                ]
            });
        }
        return {
            tag: 'iq',
            attrs: { to: 's.whatsapp.net', xmlns: 'md', type: 'set' },
            content: [{ tag: 'pair-device', attrs: {}, content: children }]
        };
    }

    async _sendPairDevice(pair, state, method) {
        for (let attempt = 0; attempt < 2; attempt++) {
            const node = this._buildPairNode({ ...pair, state, method });
            let result;
            try {
                result = await this.sendIq(node);
            }
            catch (error) {
                throw failure(error?.code || 'PRIMARY_LINK_IQ_REJECTED', error?.message || 'pair-device rejected');
            }
            if (result?.attrs?.type === 'error') {
                const errNode = getBinaryNodeChild(result, 'error');
                throw failure('PRIMARY_LINK_IQ_REJECTED', `pair-device rejected (${errNode?.attrs?.code || 'unknown'})`);
            }
            const retry = getBinaryNodeChild(result, 'retry-ts');
            if (!retry) return result;
            if (attempt === 0 && retry.attrs?.ts) {
                const ts = Number(retry.attrs.ts);
                if (Number.isFinite(ts) && ts > 0) {
                    state.timestamp = ts;
                    continue;
                }
            }
            throw failure('PRIMARY_LINK_TIMESTAMP_INVALID');
        }
        throw failure('PRIMARY_LINK_REPEATED_RETRY');
    }

    async approve(pairingCode, options = {}) {
        const code = normalizeCode(pairingCode);
        const pending = this._selectInvitation(options.invitationId);
        const ref = Buffer.from(pending.ref, 'base64');
        const noise = Buffer.from(pending.noise, 'base64');
        const wrapped = Buffer.from(pending.wrapped, 'base64');
        const codeHash = createHash('sha256').update(Buffer.concat([Buffer.from(code), ref, noise])).digest('hex');
        if (this.journal.usedCodes.includes(codeHash)) {
            throw failure('PRIMARY_LINK_CODE_ALREADY_USED');
        }
        const companionEphemeral = await unwrapWithCode(wrapped, code);
        const primaryEphemeral = Curve.generateKeyPair();
        const shared = Curve.sharedKey(primaryEphemeral.private, companionEphemeral);
        const wrappedPrimary = await wrapWithCode(code, primaryEphemeral.public);
        const finishPromise = new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                if (this.finishWaiter?.resolve === resolve) this.finishWaiter = null;
                reject(failure('PRIMARY_LINK_FINISH_TIMEOUT', 'companion_finish did not arrive'));
            }, options.timeoutMs ?? this.timeoutMs);
            timer.unref?.();
            this.finishWaiter = {
                resolve: (value) => {
                    clearTimeout(timer);
                    resolve(value);
                },
                reject
            };
        });
        const hello = {
            tag: 'iq',
            attrs: { to: 's.whatsapp.net', xmlns: 'md', type: 'set' },
            content: [{
                tag: 'link_code_companion_reg',
                attrs: { stage: 'primary_hello' },
                content: [
                    { tag: 'link_code_pairing_wrapped_primary_ephemeral_pub', attrs: {}, content: wrappedPrimary },
                    { tag: 'primary_identity_pub', attrs: {}, content: stripPrefix(this.identity.public) },
                    { tag: 'link_code_pairing_ref', attrs: {}, content: ref }
                ]
            }]
        };
        this.journal.usedCodes = [...this.journal.usedCodes, codeHash].slice(-256);
        this.activeInvitation = pending;
        this._saveJournal();
        try {
            const response = await this.sendIq(hello);
            if (response?.attrs?.type === 'error') {
                const errNode = getBinaryNodeChild(response, 'error');
                throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', `primary_hello rejected (${errNode?.attrs?.code || 'unknown'})`);
            }
            const finishNode = await finishPromise;
            const finishRef = getBinaryNodeChildBuffer(finishNode, 'link_code_pairing_ref');
            if (!finishRef || !finishRef.equals(ref)) {
                throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', 'finish ref mismatch');
            }
            const peer = getBinaryNodeChildBuffer(finishNode, 'companion_identity_public');
            if (!peer || peer.length !== 32) {
                throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', 'companion identity missing');
            }
            const bundle = getBinaryNodeChildBuffer(finishNode, 'link_code_pairing_wrapped_key_bundle');
            if (!bundle || bundle.length < 144) {
                throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', 'wrapped key bundle missing');
            }
            const salt = bundle.subarray(0, 32);
            const iv = bundle.subarray(32, 44);
            const ciphertextWithTag = bundle.subarray(44);
            const tag = ciphertextWithTag.subarray(ciphertextWithTag.length - 16);
            const ciphertext = ciphertextWithTag.subarray(0, ciphertextWithTag.length - 16);
            const key = hkdf(shared, salt, 'link_code_pairing_key_bundle_encryption_key', 32);
            let plain;
            try {
                const decipher = createDecipheriv('aes-256-gcm', key, iv);
                decipher.setAuthTag(tag);
                plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
            }
            catch {
                throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', 'key bundle did not decrypt');
            }
            const ownIdentityPub = stripPrefix(this.identity.public);
            if (plain.length !== 96 || !plain.subarray(0, 32).equals(peer) || !plain.subarray(32, 64).equals(ownIdentityPub)) {
                throw failure('PRIMARY_LINK_KEY_EXCHANGE_INVALID', 'key bundle identity mismatch');
            }
            const identityShared = Curve.sharedKey(this.identity.private, peer);
            const secretInput = Buffer.concat([shared, identityShared, plain.subarray(64, 96)]);
            const secret = hkdf(secretInput, Buffer.alloc(32), 'adv_secret', 32);
            const state = this._stateForNextLink();
            const result = await this._sendPairDevice({ ref, noise, peer, secret }, state, 'code');
            const deviceNode = getBinaryNodeChild(result, 'device');
            return this._commitLink({ pending, state, secret, method: 'code', deviceNode, result });
        }
        catch (error) {
            this.finishWaiter = null;
            this._saveJournal();
            throw error;
        }
    }

    async approveQr(qrInput, options = {}) {
        const qr = parseCompanionQr(qrInput);
        const qrHash = createHash('sha256').update(Buffer.concat([qr.ref, qr.noise, qr.peer, qr.secret])).digest('hex');
        const used = this.journal.usedQrs || [];
        if (used.includes(qrHash)) throw failure('PRIMARY_LINK_QR_ALREADY_USED');
        this.journal.usedQrs = [...used, qrHash].slice(-256);
        this._saveJournal();
        const state = this._stateForNextLink();
        const result = await this._sendPairDevice({
            ref: qr.ref,
            noise: qr.noise,
            peer: qr.peer,
            secret: qr.secret
        }, state, 'qr');
        const deviceNode = getBinaryNodeChild(result, 'device');
        return this._commitLink({ pending: { id: qrHash }, state, secret: qr.secret, method: 'qr', deviceNode, result });
    }

    _commitLink({ pending, state, secret, method, deviceNode, result }) {
        this.journal.adv = state;
        if (pending?.id) {
            this.journal.pending = this.journal.pending.filter(p => p.id !== pending.id);
        }
        const jid = deviceNode?.attrs?.jid || null;
        const deviceId = jid?.includes(':') ? parseInt(jid.split('@')[0].split(':')[1], 10) || null : null;
        const linked = {
            id: pending?.id || null,
            method,
            deviceId,
            keyIndex: state.currentIndex,
            linkedAt: Date.now(),
            jid
        };
        this.journal.linked = [...this.journal.linked, linked].slice(-100);
        this.activeInvitation = null;
        this._saveJournal();
        this.emit('primary_linked', linked);
        return {
            status: 'linked',
            ...linked,
            advSecret: secret.toString('base64'),
            response: result
        };
    }

    listLinkedDevices() {
        return this.journal.linked.map(item => ({ ...item }));
    }

    close() {
        if (this.finishWaiter) {
            const waiter = this.finishWaiter;
            this.finishWaiter = null;
            waiter.reject(failure('PRIMARY_LINK_CONNECTION_CLOSED'));
        }
    }
}

export const primaryLinkingFailure = failure;

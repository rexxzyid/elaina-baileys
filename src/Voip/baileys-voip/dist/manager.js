import { EventEmitter } from 'node:events';
import { createVoipHost, tapCallStanzas } from './baileys-host.js';
import { Call } from './call.js';
import { createNodeDatachannelDialer } from './relay/node.js';
import { forwardEngineLogs, loadEngine } from './wasm.js';
/** A call ringing on this device. Answer it with `accept()` or decline it with `reject()`. */
export class IncomingCall {
    manager;
    wire;
    /** @internal */
    constructor(manager, wire) {
        this.manager = manager;
        this.wire = wire;
    }
    get id() {
        return this.wire.action.call_id;
    }
    /** The caller's device jid (for a group invitation, the inviting device). */
    get from() {
        return this.wire.from;
    }
    /** The caller's user jid (LID or PN); for a group call, who started it. */
    get caller() {
        return this.wire.action.call_creator;
    }
    /** The caller's phone number jid, when WhatsApp shared it. */
    get callerPn() {
        return this.wire.action.caller_pn;
    }
    /** The caller's push name, when present. */
    get name() {
        return this.wire.notify;
    }
    /** True for a video call. Answer with `accept({ video: true })` to send video back. */
    get isVideo() {
        return this.wire.action.is_video ?? false;
    }
    /** True for a group call or an invitation into one. */
    get isGroup() {
        return !!(this.wire.action.is_group || this.wire.action.group_jid || this.wire.group);
    }
    /** The WhatsApp group the call belongs to, if any. */
    get groupJid() {
        return this.wire.action.group_jid ?? this.wire.group?.groupJid;
    }
    /** Who is in the group call already, from the roster the offer carried. */
    get participants() {
        return this.wire.group?.participants ?? [];
    }
    /**
     * Answers and resolves with the call, in `Connecting` and then `Active`. With `video` a video
     * call is answered with video; it fails for a voice call.
     */
    accept(options = {}) {
        return this.manager.accept(this, options);
    }
    /** Declines the call on every device. */
    reject() {
        return this.manager.reject(this.id, this.from, this.caller);
    }
}
/**
 * `https://call.whatsapp.com/<voice|video>/<token>` -> media. Also takes regional
 * `call.<region>.whatsapp.com` hosts, `web.whatsapp.com/call/...`, and the older `audio` segment,
 * matching what whatsapp-rust and WA Web parse.
 */
function linkMedia(link) {
    const match = /^https:\/\/(?:call(?:\.[a-z0-9.-]+)?\.whatsapp\.com|web\.whatsapp\.com\/call)\/(voice|audio|video)\//i.exec(link.trim());
    if (!match)
        return undefined;
    return match[1].toLowerCase() === 'video' ? 'video' : 'audio';
}
/**
 * Calls on one Baileys socket.
 *
 * Events:
 * - `incoming(call: IncomingCall)` for each call ringing on this device, 1:1 or group
 * - `missed(callId, reason, info)` when one stopped ringing unanswered, or was offered while
 *   this device was offline (`reason` is `offline`, `remote`, or the peer's terminate reason)
 * - `endedElsewhere(callId, outcome, info)` when another of your devices answered (`accepted`)
 *   or declined (`rejected`) it
 * - `groupCallNotice(notice: GroupCallNotice)` when a group call started in one of your groups
 * - `error(error)`
 */
export class CallManager extends EventEmitter {
    sock;
    engine;
    calls = new Map();
    pending = new Map();
    /** Ringing calls an `accept()` is in flight for. */
    accepting = new Set();
    destroyed = false;
    untap;
    onConnection;
    onCallEvent;
    queue = Promise.resolve();
    ready;
    /**
     * @internal Use `createCallManager`. `createEngine` replaces the WASM engine in tests.
     */
    constructor(sock, options = {}, createEngine) {
        super();
        this.sock = sock;
        const host = createVoipHost(sock, options.dialRelay ?? createNodeDatachannelDialer());
        const engine = createEngine
            ? Promise.resolve().then(() => createEngine(host))
            : loadEngine().then(wasm => {
                forwardEngineLogs(wasm, sock.logger);
                return new wasm.VoipEngine(host);
            });
        this.ready = engine.then(created => (this.engine = created));
        this.ready.catch(error => this.reportError(error));
        // Stanzas are ingested one at a time and in order, like the native client does. The engine's
        // decision on who acks each stanza goes back to Baileys.
        this.untap = tapCallStanzas(sock, stanza => {
            const decision = this.queue.then(() => this.ingest(stanza), () => this.ingest(stanza));
            // A failure is reported, falls back to Baileys' ack and never blocks the stanzas after it.
            const settled = decision.catch(error => {
                this.reportError(error);
                return 'baileys';
            });
            this.queue = settled;
            return settled;
        });
        this.onConnection = update => {
            if (update.connection !== 'close')
                return;
            for (const call of this.calls.values())
                call.connectionLost();
            this.pending.clear();
            this.engine?.disconnect();
        };
        this.onCallEvent = events => {
            for (const event of events) {
                if (event.status === 'ringing')
                    this.calls.get(event.id)?.ringing();
            }
        };
        sock.ev.on('connection.update', this.onConnection);
        sock.ev.on('call', this.onCallEvent);
    }
    /** Calls currently set up or in progress, by call id. */
    get active() {
        return this.calls;
    }
    /** Calls ringing on this device, by call id. */
    get ringing() {
        return this.pending;
    }
    get(callId) {
        return this.calls.get(callId);
    }
    /**
     * Calls `jid` (a PN or LID user jid). Resolves once the offer was sent, with the call in
     * `Offering`; wait for `Active` with `entersState(call, CallStatus.Active, 30_000)`.
     */
    async place(jid, options = {}) {
        const engine = await this.ready;
        return this.track(engine.call(jid, !!options.video, options.fps), 'outgoing', 'direct', options);
    }
    /**
     * Starts a group call. `targets` is either a list of user jids (two or more, or one with
     * `options.group`) or a group jid (`...@g.us`), which rings every member of that group.
     */
    async placeGroupCall(targets, options = {}) {
        const engine = await this.ready;
        const video = !!options.video;
        const placing = typeof targets === 'string'
            ? engine.groupCallById(targets, video, options.fps)
            : engine.groupCall(targets, options.group, video, options.fps);
        return this.track(placing, 'outgoing', 'group', options);
    }
    /**
     * Joins a call link (`https://call.whatsapp.com/<media>/<token>` or the bare token). Resolves
     * once WhatsApp accepted the join, in `Waiting` while an admin has to admit you, then `Active`.
     */
    async joinCallLink(link, options = {}) {
        const engine = await this.ready;
        const media = linkMedia(link) ?? options.media ?? (options.video ? 'video' : 'audio');
        return this.track(engine.callLink(link, media, !!options.video, options.fps), 'outgoing', 'group', options);
    }
    /** Creates a reusable call link. */
    async createCallLink(media = 'audio') {
        const engine = await this.ready;
        return (await engine.createCallLink(media));
    }
    /** Looks a call link up without joining it: who made it and whether it has a waiting room. */
    async previewCallLink(link, media) {
        const engine = await this.ready;
        return (await engine.previewCallLink(link, linkMedia(link) ?? media ?? 'audio'));
    }
    /** @internal */
    async accept(incoming, options) {
        const engine = await this.ready;
        if (!this.pending.has(incoming.id) || this.accepting.has(incoming.id)) {
            throw new Error(`Call ${incoming.id} is not ringing`);
        }
        // Checked here, before the engine starts answering, so the offer stays ringing to answer as voice.
        if (options.video && !incoming.isVideo) {
            throw new Error(`Call ${incoming.id} is a voice call; answer it without video, then startVideo()`);
        }
        // Claimed while the engine answers, so a second accept() or a reject() cannot race it. Once the
        // engine has started answering, a failure can have used up the offer, so it stops ringing here.
        this.accepting.add(incoming.id);
        try {
            const call = await this.track(engine.accept(incoming.id, !!options.video, options.fps), 'incoming', incoming.isGroup ? 'group' : 'direct', options);
            this.pending.delete(incoming.id);
            return call;
        }
        catch (error) {
            this.pending.delete(incoming.id);
            throw error;
        }
        finally {
            this.accepting.delete(incoming.id);
        }
    }
    /** @internal */
    async reject(callId, from, creator) {
        const engine = await this.ready;
        if (this.accepting.has(callId))
            throw new Error(`Call ${callId} is being accepted`);
        const retained = this.pending.delete(callId);
        if (retained) {
            await engine.reject(callId);
        }
        else {
            await engine.rejectCall(callId, from, creator);
        }
    }
    /** Hangs up every call and stops listening to the socket. */
    async destroy() {
        this.destroyed = true;
        this.untap();
        this.sock.ev.off('connection.update', this.onConnection);
        this.sock.ev.off('call', this.onCallEvent);
        await Promise.allSettled([...this.calls.values()].map(call => call.hangup()));
        this.pending.clear();
        this.engine?.disconnect();
    }
    /** Emits `error` when someone listens, otherwise logs through the socket's logger. */
    reportError(error) {
        if (this.listenerCount('error'))
            this.emit('error', error);
        else
            this.sock.logger?.error({ err: error }, 'baileys-voip: call handling failed');
    }
    async track(creating, direction, kind, options) {
        const created = await creating;
        if (this.destroyed) {
            // destroy() hung up the calls it knew of; this one finished setting up after that.
            await created.terminate().catch(() => { });
            throw new Error('CallManager was destroyed');
        }
        const call = new Call(created, direction, { kind, video: !!options.video });
        this.calls.set(call.id, call);
        call.on('ended', () => this.calls.delete(call.id));
        call.refresh();
        return call;
    }
    async ingest(stanza) {
        const engine = await this.ready;
        const ingested = (await engine.ingest(stanza));
        const ack = ingested.ack === 'engine' ? 'handled' : 'baileys';
        if (this.destroyed)
            return ack;
        // Notices first, then the stanza's own call, then controls that waited for it. The engine
        // has decided the ack by now, so a throwing listener is reported without changing it.
        const noticed = new Set();
        for (const notice of ingested.notices) {
            noticed.add(notice.call_id);
            this.announce(() => this.notice(notice));
        }
        const { call } = ingested;
        if (call)
            this.announce(() => this.dispatch(call, noticed));
        for (const control of ingested.controls)
            this.announce(() => this.dispatch(control, noticed));
        return ack;
    }
    announce(deliver) {
        try {
            deliver();
        }
        catch (error) {
            this.reportError(error);
        }
    }
    notice(notice) {
        this.pending.delete(notice.call_id);
        const info = { from: notice.from, timestamp: notice.timestamp };
        if (notice.type === 'missed')
            this.emit('missed', notice.call_id, notice.reason, info);
        else
            this.emit('endedElsewhere', notice.call_id, notice.outcome, info);
    }
    dispatch(wire, noticed) {
        const action = wire.action;
        const call = this.calls.get(action.call_id);
        if (call) {
            call.signal(action);
            return;
        }
        switch (action.type) {
            case 'offer': {
                if (wire.offline)
                    return;
                const incoming = new IncomingCall(this, wire);
                this.pending.set(action.call_id, incoming);
                this.emit('incoming', incoming);
                return;
            }
            case 'offer_notice':
                this.emit('groupCallNotice', {
                    callId: action.call_id,
                    creator: action.call_creator,
                    from: wire.from,
                    isVideo: !!action.is_video,
                    isGroup: !!action.is_group
                });
                return;
            case 'terminate':
            case 'reject':
                // The engine reports unanswered calls as notices; this covers anything it did not.
                if (this.pending.delete(action.call_id) && !noticed.has(action.call_id)) {
                    this.emit('missed', action.call_id, action.reason ?? 'remote', { from: wire.from, timestamp: wire.timestamp });
                }
        }
    }
}
export function createCallManager(sock, options) {
    return new CallManager(sock, options);
}

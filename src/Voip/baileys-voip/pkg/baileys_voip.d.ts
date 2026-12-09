/* tslint:disable */
/* eslint-disable */

/**
 * A live call. PCM is signed 16-bit, mono, 16 kHz, 960 samples (60 ms) per frame; in a group
 * call it is the engine's mix of every participant. Video is H.264 Annex-B access units.
 */
export class VoipCall {
    private constructor();
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Accept the peer's outstanding video upgrade request.
     */
    acceptVideo(fps?: number | null): Promise<any>;
    admitWaitingUser(jid: string): Promise<any>;
    denyWaitingUser(jid: string): Promise<any>;
    /**
     * `{ snapshot, waitingRoom, raisedHands, screenShares }` for a group or call-link call,
     * `undefined` for a 1:1 call.
     */
    groupState(): any;
    /**
     * Invite a user who is not in the roster yet.
     */
    inviteParticipant(jid: string): Promise<any>;
    isMuted(): boolean;
    /**
     * True once a 1:1 call's media is up. Always false for a group call; use the roster.
     */
    mediaConnected(): boolean;
    /**
     * The media engine's counters for this call, as a debug string. For diagnostics only: the
     * format is not stable.
     */
    mediaStats(): string;
    /**
     * The next call event as `{ type, ... }`, or `undefined` once the stream ended.
     */
    nextEvent(): Promise<any>;
    /**
     * `calling`, `ringing`, `waiting`, `connecting`, `active` or `ended`.
     */
    phase(): string;
    /**
     * The next decoded frame, or `undefined` once the call ended.
     */
    pullPcm(): Promise<any>;
    /**
     * The next received access unit as `{ data, keyframe, orientation, sender?, device?, pid?,
     * timestamp, generation }`, or `undefined` once the call ended.
     */
    pullVideo(): Promise<any>;
    /**
     * Queue one microphone frame. Returns false when the queue is full or the call ended.
     */
    pushPcm(frame: Int16Array): boolean;
    /**
     * Queue one Annex-B access unit with its 90 kHz timestamp. Returns false when the queue is
     * full or the call ended. Units pushed while video is off are dropped when it starts.
     */
    pushVideo(access_unit: Uint8Array, timestamp: number): boolean;
    /**
     * Re-send an upgrade request the peer has not answered yet.
     */
    reRequestVideoUpgrade(): Promise<any>;
    /**
     * Ask the peer (every video sender in a group) for a keyframe. Throttled by the engine.
     */
    requestPeerKeyframe(immediate: boolean): void;
    /**
     * Re-add our video direction in a call that is already video, after `stopVideo()`.
     */
    resumeVideo(fps?: number | null): Promise<any>;
    /**
     * Ring a roster member who is not connected.
     */
    ringParticipant(jid: string): Promise<any>;
    /**
     * Send an emoji reaction; an empty string removes ours.
     */
    sendReaction(emoji: string): void;
    /**
     * Require (or stop requiring) admin approval to join this call-link call.
     */
    setApprovalRequired(enabled: boolean): Promise<any>;
    setHandRaised(raised: boolean): Promise<any>;
    setMuted(muted: boolean): Promise<any>;
    /**
     * Turn forward error correction on our video on or off (1:1 calls only; on by default).
     */
    setVideoFec(enabled: boolean): void;
    /**
     * Camera rotation in quarter turns clockwise (0..=3).
     */
    setVideoOrientation(orientation: number): Promise<any>;
    startScreenShare(screen_share_id?: number | null): Promise<any>;
    /**
     * Ask the peer to upgrade this call to video, sending from the pushed access units.
     * In a group call whose roster is video this just starts sending.
     */
    startVideo(fps?: number | null): Promise<any>;
    stats(): any;
    stopScreenShare(): Promise<any>;
    /**
     * Stop sending video. The peer's video keeps arriving.
     */
    stopVideo(): Promise<any>;
    /**
     * Hang up. Resolves with `notified`, `partly`, `local` or `already-ended`.
     */
    terminate(): Promise<any>;
    /**
     * `{ local, peer }` video states, or `undefined` once the call ended.
     */
    videoStates(): any;
    /**
     * Resolves once the call ended for any reason.
     */
    waitEnded(): Promise<any>;
    readonly creator: string;
    readonly id: string;
    /**
     * The jid the call was placed to or received from, before any device answered.
     */
    readonly initialPeer: string;
    /**
     * The other side's jid: the answering device of a 1:1 call, `<call-id>@call` for a group.
     */
    readonly peer: string;
}

/**
 * One Baileys socket's calls. Create it once per socket with the `VoipHost` for that socket.
 */
export class VoipEngine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Send the early call-scoped `<accept>` for a retained group invitation; `accept(callId)`
     * attaches media afterwards.
     */
    acceptGroupInvite(call_id: string): Promise<any>;
    /**
     * Answer a retained offer: a 1:1 call or a group invitation. `video` answers a video offer
     * with video; it fails on an audio-only offer.
     */
    accept(call_id: string, video: boolean, fps?: number | null): Promise<any>;
    /**
     * Join a call link (token or `https://call.whatsapp.com/<media>/<token>`) of `media`
     * (`audio` or `video`). Resolves once the join request is accepted, possibly into the waiting
     * room; media attaches once admitted.
     */
    callLink(link: string, media: string, video: boolean, fps?: number | null): Promise<any>;
    /**
     * Place a 1:1 call to `peer` (a PN or LID user jid); `video` makes it a video call.
     */
    call(peer: string, video: boolean, fps?: number | null): Promise<any>;
    /**
     * Create a reusable call link. Resolves with `{ token, media, url }`.
     */
    createCallLink(media: string): Promise<any>;
    /**
     * The socket closed: end every call locally and send nothing.
     */
    disconnect(): void;
    /**
     * Forget a pending offer without answering it.
     */
    forget(call_id: string): void;
    /**
     * Ring every current member of the WhatsApp group `group`.
     */
    groupCallById(group: string, video: boolean, fps?: number | null): Promise<any>;
    /**
     * Ring `targets` (user jids) in an ad-hoc group call, or with `group` a call bound to that
     * WhatsApp group that rings `targets` only.
     */
    groupCall(targets: Array<any>, group: string | null | undefined, video: boolean, fps?: number | null): Promise<any>;
    /**
     * Feed one inbound `<call>` stanza (binary-encoded). Resolves with
     * `{ ack: 'host' | 'engine', notices, call?, controls }`. With `ack: 'engine'` the engine sent
     * (or deliberately withheld) the ack and the host must not send its own. Offers and group
     * invitations are retained so `accept(callId)` can answer them.
     */
    ingest(stanza: Uint8Array | number[]): Promise<any>;
    constructor(host: any);
    /**
     * Send the early `<preaccept>` for a retained group invitation.
     */
    preacceptGroupInvite(call_id: string): Promise<any>;
    /**
     * Look a call link up without joining it.
     */
    previewCallLink(link: string, media: string): Promise<any>;
    /**
     * Decline by signaling identifiers alone, for an offer this engine did not retain.
     */
    rejectCall(call_id: string, peer: string, creator: string): Promise<any>;
    /**
     * Decline a retained offer on every device (1:1 or group).
     */
    reject(call_id: string): Promise<any>;
}

export function install_clocks(): void;

/**
 * Sends the engine's log records at `level` and above (`trace`, `debug`, `info`, `warn`,
 * `error`, or `silent`) to `sink(level, target, message)`. Calling it again replaces both.
 */
export function setVoipLogger(sink: Function | null | undefined, level: string): void;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_voipcall_free: (a: number, b: number) => void;
    readonly __wbg_voipengine_free: (a: number, b: number) => void;
    readonly install_clocks: () => void;
    readonly setVoipLogger: (a: number, b: number, c: number) => void;
    readonly voipcall_acceptVideo: (a: number, b: number, c: number) => any;
    readonly voipcall_admitWaitingUser: (a: number, b: number, c: number) => any;
    readonly voipcall_creator: (a: number) => [number, number];
    readonly voipcall_denyWaitingUser: (a: number, b: number, c: number) => any;
    readonly voipcall_groupState: (a: number) => any;
    readonly voipcall_id: (a: number) => [number, number];
    readonly voipcall_initialPeer: (a: number) => [number, number];
    readonly voipcall_inviteParticipant: (a: number, b: number, c: number) => any;
    readonly voipcall_isMuted: (a: number) => number;
    readonly voipcall_mediaConnected: (a: number) => number;
    readonly voipcall_mediaStats: (a: number) => [number, number];
    readonly voipcall_nextEvent: (a: number) => any;
    readonly voipcall_peer: (a: number) => [number, number];
    readonly voipcall_phase: (a: number) => [number, number];
    readonly voipcall_pullPcm: (a: number) => any;
    readonly voipcall_pullVideo: (a: number) => any;
    readonly voipcall_pushPcm: (a: number, b: any) => number;
    readonly voipcall_pushVideo: (a: number, b: any, c: number) => number;
    readonly voipcall_reRequestVideoUpgrade: (a: number) => any;
    readonly voipcall_requestPeerKeyframe: (a: number, b: number) => void;
    readonly voipcall_resumeVideo: (a: number, b: number, c: number) => any;
    readonly voipcall_ringParticipant: (a: number, b: number, c: number) => any;
    readonly voipcall_sendReaction: (a: number, b: number, c: number) => [number, number];
    readonly voipcall_setApprovalRequired: (a: number, b: number) => any;
    readonly voipcall_setHandRaised: (a: number, b: number) => any;
    readonly voipcall_setMuted: (a: number, b: number) => any;
    readonly voipcall_setVideoFec: (a: number, b: number) => void;
    readonly voipcall_setVideoOrientation: (a: number, b: number) => any;
    readonly voipcall_startScreenShare: (a: number, b: number) => any;
    readonly voipcall_startVideo: (a: number, b: number, c: number) => any;
    readonly voipcall_stats: (a: number) => any;
    readonly voipcall_stopScreenShare: (a: number) => any;
    readonly voipcall_stopVideo: (a: number) => any;
    readonly voipcall_terminate: (a: number) => any;
    readonly voipcall_videoStates: (a: number) => any;
    readonly voipcall_waitEnded: (a: number) => any;
    readonly voipengine_accept: (a: number, b: number, c: number, d: number, e: number, f: number) => any;
    readonly voipengine_acceptGroupInvite: (a: number, b: number, c: number) => any;
    readonly voipengine_call: (a: number, b: number, c: number, d: number, e: number, f: number) => any;
    readonly voipengine_callLink: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => any;
    readonly voipengine_createCallLink: (a: number, b: number, c: number) => any;
    readonly voipengine_disconnect: (a: number) => void;
    readonly voipengine_forget: (a: number, b: number, c: number) => void;
    readonly voipengine_groupCall: (a: number, b: any, c: number, d: number, e: number, f: number, g: number) => any;
    readonly voipengine_groupCallById: (a: number, b: number, c: number, d: number, e: number, f: number) => any;
    readonly voipengine_ingest: (a: number, b: number, c: number) => any;
    readonly voipengine_new: (a: any) => number;
    readonly voipengine_preacceptGroupInvite: (a: number, b: number, c: number) => any;
    readonly voipengine_previewCallLink: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly voipengine_reject: (a: number, b: number, c: number) => any;
    readonly voipengine_rejectCall: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => any;
    readonly wasm_bindgen_13ee6a147c6270a5___convert__closures_____invoke___js_sys_62c4848bdc3ceed3___Function_fn_wasm_bindgen_13ee6a147c6270a5___JsValue_____wasm_bindgen_13ee6a147c6270a5___sys__Undefined___js_sys_62c4848bdc3ceed3___Function_fn_wasm_bindgen_13ee6a147c6270a5___JsValue_____wasm_bindgen_13ee6a147c6270a5___sys__Undefined_______true_: (a: number, b: number, c: any, d: any) => void;
    readonly wasm_bindgen_13ee6a147c6270a5___convert__closures_____invoke___wasm_bindgen_13ee6a147c6270a5___JsValue__core_d941ad8722425d2e___result__Result_____wasm_bindgen_13ee6a147c6270a5___JsError___true_: (a: number, b: number, c: any) => [number, number];
    readonly wasm_bindgen_13ee6a147c6270a5___convert__closures_____invoke___wasm_bindgen_13ee6a147c6270a5___JsValue______true_: (a: number, b: number, c: any) => void;
    readonly wasm_bindgen_13ee6a147c6270a5___convert__closures_____invoke_______true_: (a: number, b: number) => void;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_destroy_closure: (a: number, b: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;

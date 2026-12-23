import { EventEmitter } from 'node:events';
import type { WASocket } from './baileys-types.js';
import { Call } from './call.js';
import type { RelayDialer, VoipHost } from './host.js';
import { type VoipEngine } from './wasm.js';
import type { CallLink, CallLinkPreview, CallMedia, GroupCallParticipant, GroupCallRoster, WireCall } from './wire.js';
export interface CallMediaOptions {
    /** Send and receive video from the start. Defaults to false. */
    video?: boolean;
    /** Frame rate of the video you send. Defaults to 15. */
    fps?: number;
}
export interface GroupCallOptions extends CallMediaOptions {
    /**
     * With an array of targets: bind the call to this WhatsApp group (`...@g.us`), ringing only
     * `targets`. To ring every member, pass the group jid itself as the target instead.
     */
    group?: string;
    voiceChat?: boolean;
}
export interface JoinCallLinkOptions extends CallMediaOptions {
    /**
     * The link's media, when `link` is a bare token. A URL says it itself. Defaults to `video` when
     * `video` is set, otherwise `audio`.
     */
    media?: CallMedia;
}
/** Why a call stopped ringing here without being answered. */
export type MissedCallReason = 'offline' | 'remote' | 'unknown' | (string & {});
export interface MissedCallInfo {
    from: string;
    /** Seconds since the epoch, when WhatsApp sent one. */
    timestamp?: number;
}
/** A call ringing on this device. Answer it with `accept()` or decline it with `reject()`. */
export declare class IncomingCall {
    private readonly manager;
    private readonly wire;
    /** @internal */
    constructor(manager: CallManager, wire: WireCall);
    get id(): string;
    /** The caller's device jid (for a group invitation, the inviting device). */
    get from(): string;
    /** The caller's user jid (LID or PN); for a group call, who started it. */
    get caller(): string;
    /** The caller's phone number jid, when WhatsApp shared it. */
    get callerPn(): string | undefined;
    /** The caller's push name, when present. */
    get name(): string | undefined;
    /** True for a video call. Answer with `accept({ video: true })` to send video back. */
    get isVideo(): boolean;
    /** True for a group call or an invitation into one. */
    get isGroup(): boolean;
    get isVoiceChat(): boolean;
    get silenceReason(): string | undefined;
    /** The WhatsApp group the call belongs to, if any. */
    get groupJid(): string | undefined;
    /** Who is in the group call already, from the roster the offer carried. */
    get participants(): GroupCallParticipant[];
    /**
     * Answers and resolves with the call, in `Connecting` and then `Active`. With `video` a video
     * call is answered with video; it fails for a voice call.
     */
    accept(options?: CallMediaOptions): Promise<Call>;
    /** Declines the call on every device. */
    reject(): Promise<void>;
}
/** A group call started in a group you are in. It does not ring; join from your phone. */
export interface GroupCallNotice {
    callId: string;
    creator: string;
    from: string;
    isVideo: boolean;
    isGroup: boolean;
    isVoiceChat: boolean;
    silenceReason?: string;
}
export interface CallManagerOptions {
    /**
     * Opens the link to WhatsApp's media relay. Defaults to node-datachannel (install it with
     * `npm i node-datachannel`); in a browser pass `createBrowserDatachannelDialer()`.
     */
    dialRelay?: RelayDialer;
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
export declare class CallManager extends EventEmitter {
    private readonly sock;
    private engine;
    private readonly calls;
    private readonly pending;
    /** Ringing calls an `accept()` is in flight for. */
    private readonly accepting;
    private destroyed;
    private readonly untap;
    private readonly onConnection;
    private readonly onCallEvent;
    private queue;
    private readonly ready;
    /**
     * @internal Use `createCallManager`. `createEngine` replaces the WASM engine in tests.
     */
    constructor(sock: WASocket, options?: CallManagerOptions, createEngine?: (host: VoipHost) => VoipEngine);
    /** Calls currently set up or in progress, by call id. */
    get active(): ReadonlyMap<string, Call>;
    /** Calls ringing on this device, by call id. */
    get ringing(): ReadonlyMap<string, IncomingCall>;
    get(callId: string): Call | undefined;
    /**
     * Calls `jid` (a PN or LID user jid). Resolves once the offer was sent, with the call in
     * `Offering`; wait for `Active` with `entersState(call, CallStatus.Active, 30_000)`.
     */
    place(jid: string, options?: CallMediaOptions): Promise<Call>;
    /**
     * Starts a group call. `targets` is either a list of user jids (two or more, or one with
     * `options.group`) or a group jid (`...@g.us`), which rings every member of that group.
     */
    placeGroupCall(targets: string[] | string, options?: GroupCallOptions): Promise<Call>;
    /**
     * Joins a call link (`https://call.whatsapp.com/<media>/<token>` or the bare token). Resolves
     * once WhatsApp accepted the join, in `Waiting` while an admin has to admit you, then `Active`.
     */
    joinCallLink(link: string, options?: JoinCallLinkOptions): Promise<Call>;
    /** Creates a reusable call link. */
    createCallLink(media?: CallMedia): Promise<CallLink>;
    /** Looks a call link up without joining it: who made it and whether it has a waiting room. */
    previewCallLink(link: string, media?: CallMedia): Promise<CallLinkPreview>;
    /** @internal */
    accept(incoming: IncomingCall, options: CallMediaOptions): Promise<Call>;
    /** @internal */
    reject(callId: string, from: string, creator: string): Promise<void>;
    /** Hangs up every call and stops listening to the socket. */
    destroy(): Promise<void>;
    /** Emits `error` when someone listens, otherwise logs through the socket's logger. */
    private reportError;
    private track;
    private ingest;
    private announce;
    private notice;
    private dispatch;
}
export declare function createCallManager(sock: WASocket, options?: CallManagerOptions): CallManager;
export type { GroupCallRoster };

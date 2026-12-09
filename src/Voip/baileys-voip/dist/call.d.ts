import { EventEmitter } from 'node:events';
import type { AudioPlayer } from './player.js';
import { CallReceiver } from './receiver.js';
import { VideoPlayer } from './video-player.js';
import { VideoReceiver } from './video-receiver.js';
import type { WasmCall } from './wasm.js';
import type { GroupCallParticipant, GroupCallState, VideoState, WaitingRoom } from './wire.js';
export declare enum CallStatus {
    /** Outgoing: the offer is out, no device is ringing yet. */
    Offering = "offering",
    /** Outgoing: the peer's devices are ringing. */
    Ringing = "ringing",
    /** Call link: waiting in the waiting room for an admin to admit us. */
    Waiting = "waiting",
    /** Answered; the media relay is being set up. */
    Connecting = "connecting",
    /** Media flows. */
    Active = "active",
    Ended = "ended"
}
export type CallEndReason = {
    by: 'local';
} | {
    by: 'peer';
    reason?: string;
} | {
    by: 'media';
    reason: string;
    detail?: string;
}
/** The Baileys socket closed. */
 | {
    by: 'connection';
};
export interface CallState {
    status: CallStatus;
    /** Set once `status` is `Ended`. */
    endReason?: CallEndReason;
}
export interface CallStats {
    codec: 'mlow';
    rtpReceived: number;
    audioFramesDecoded: number;
    audioFramesDelivered: number;
    audioFramesConcealed: number;
    /** Frames decoded by the Opus decoder (participants that send standard Opus). */
    foreignFramesDecoded: number;
    /** Frames dropped because no decoder for their codec was available. */
    audioFramesWithoutDecoder: number;
    srtpUnprotectFailed: number;
    inboundDropped: number;
    sinkDropped: number;
    videoRtpReceived: number;
    videoAccessUnitsCompleted: number;
    videoSinkDropped: number;
    videoRtpLost: number;
    peerKeyframeRequests: number;
    /** Microphone frames dropped because the engine queue was full. */
    framesDropped: number;
    /** Video access units dropped because the engine queue was full. */
    videoFramesDropped: number;
}
/** What kind of call this is. A 1:1 call becomes `group` once someone else is invited. */
export type CallKind = 'direct' | 'group';
export interface VideoOptions {
    /**
     * Frame rate of the access units you send, which sets the RTP clock step between them.
     * Defaults to the subscribed VideoPlayer's resource rate, or 15.
     */
    fps?: number;
}
/** A reaction someone sent in a group call. */
export interface CallReaction {
    participant: string;
    device: string;
    /** The emoji, absent when `removed`. */
    emoji?: string;
    removed: boolean;
}
/**
 * A WhatsApp call: 1:1 or group, voice or video. Mirrors discord.js' VoiceConnection: a status with
 * `stateChange`, a player subscription for outgoing audio (and video) and a receiver for incoming
 * media.
 *
 * Events:
 * - `stateChange(oldState, newState)`, and one event per status name with the same arguments
 * - `error(error)`, `debug(event)` for every engine event
 * - video: `videoUpgradeRequest(jid)` when the peer asks to turn video on (answer with
 *   `acceptVideo()`), `peerVideo(state, jid)` when a peer's video state changes,
 *   `keyframeNeeded()` when the engine wants an IDR from us
 * - group: `rosterUpdate(roster)`, `participantJoin(participant)`, `participantLeave(participant)`,
 *   `handRaised(jid, raised)`, `reaction(reaction)`, `screenShare(jid, state)`,
 *   `waitingRoom(room)`
 */
export declare class Call extends EventEmitter {
    private readonly wasm;
    readonly direction: 'outgoing' | 'incoming';
    readonly receiver: CallReceiver;
    /** Incoming video, per sender. Also reachable as `call.receiver.video(jid)`. */
    readonly videoReceiver: VideoReceiver;
    private current;
    private player;
    private videoPlayer;
    /** Identity of the current subscription of each kind, so a stale handle cannot detach a newer one. */
    private audioSubscription;
    private videoSubscription;
    private framesDropped;
    private videoFramesDropped;
    private localHangup;
    private hangingUp;
    private peerReason;
    private mediaClose;
    private lostConnection;
    private eventsDrained;
    private sendingVideo;
    /**
     * Bumped by stopVideo(), so a start that completes after a stop leaves video off. A start that
     * fails changes nothing, so it cannot cancel an earlier start.
     */
    private videoStops;
    /**
     * Video starts and stops reach the engine one at a time, in call order. A start can wait on the
     * engine (a group call's lock), and a stop that overtook it would leave the engine sending.
     */
    private videoQueue;
    private grouped;
    /** Connected participants of the last roster, by user jid. */
    private connected;
    private readonly sink;
    private readonly videoSink;
    /** @internal */
    constructor(wasm: WasmCall, direction: 'outgoing' | 'incoming', options?: {
        kind?: CallKind;
        video?: boolean;
    });
    get id(): string;
    /**
     * The other side: the answering device (or the user, before one answered) of a 1:1 call, and
     * `<call-id>@call` for a group call.
     */
    get peer(): string;
    /** Who started the call. */
    get creator(): string;
    get kind(): CallKind;
    get isGroup(): boolean;
    get state(): CallState;
    get status(): CallStatus;
    get muted(): boolean;
    /** True while we send video. */
    get videoEnabled(): boolean;
    /** WhatsApp's video state of each direction, or undefined once the call ended. */
    get videoStates(): {
        local: VideoState;
        peer: VideoState;
    } | undefined;
    /** @internal The media engine's counters as a debug string, for diagnostics. Not a stable format. */
    get mediaStats(): string;
    /** Roster, waiting room, raised hands and screen shares. Undefined for a 1:1 call. */
    get groupState(): GroupCallState | undefined;
    /** Everyone connected to a group call (you included), from the latest roster. Empty for a 1:1 call. */
    get participants(): GroupCallParticipant[];
    /** The waiting room of a call-link call, when it has one. */
    get waitingRoom(): WaitingRoom | undefined;
    /**
     * Plays `player` into this call: an AudioPlayer for the microphone side, a VideoPlayer for the
     * camera side. A call has at most one of each; subscribing replaces it. A VideoPlayer only
     * sends while video is on (`startVideo()`, an accepted upgrade or a video call).
     */
    subscribe(player: AudioPlayer): {
        player: AudioPlayer;
        unsubscribe(): void;
    };
    subscribe(player: VideoPlayer): {
        player: VideoPlayer;
        unsubscribe(): void;
    };
    /** Mutes the microphone side and tells the other side, like the mute button in the app. */
    setMuted(muted: boolean): Promise<void>;
    /**
     * Turns our video on. In a 1:1 call this asks the peer to upgrade to video; in a group call
     * whose media is video it starts sending. Frames come from the subscribed VideoPlayer.
     */
    startVideo(options?: VideoOptions): Promise<void>;
    /** Accepts the peer's request to upgrade to video (`videoUpgradeRequest`), sending ours too. */
    acceptVideo(options?: VideoOptions): Promise<void>;
    /** Turns our video back on after `stopVideo()` in a call that is already video. */
    resumeVideo(options?: VideoOptions): Promise<void>;
    /**
     * The engine turned our video on. A call that ended meanwhile stays without video, and so does
     * one where stopVideo() was called meanwhile.
     */
    private videoStarted;
    /** Stops sending video. The other side's video keeps arriving. */
    stopVideo(): Promise<void>;
    /** Runs `op` after every video start or stop called before it, whether those succeeded or not. */
    private queueVideo;
    /** Re-sends a video upgrade request the peer has not answered yet. */
    reRequestVideoUpgrade(): Promise<void>;
    /** Rotation of our camera in quarter turns clockwise (0 to 3). */
    setVideoOrientation(quarterTurns: 0 | 1 | 2 | 3): Promise<void>;
    /** Asks the other side (every video sender, in a group) for a keyframe. Throttled. */
    requestKeyframe(): void;
    /** Forward error correction on our video in a 1:1 call. On by default. */
    setVideoFec(enabled: boolean): void;
    /** Invites `jid` (a user not in the call yet). A 1:1 call becomes a group call. */
    invite(jid: string): Promise<void>;
    /** Rings `jid` again, a roster member who is not connected. */
    ring(jid: string): Promise<void>;
    /** Raises (or lowers) our hand in a group call. */
    raiseHand(raised?: boolean): Promise<void>;
    /** Sends an emoji reaction in a group call; an empty string removes ours. */
    react(emoji: string): void;
    /** Marks our video as a screen share, or back as camera with `stopScreenShare()`. */
    startScreenShare(screenShareId?: number): Promise<void>;
    stopScreenShare(): Promise<void>;
    /** Call links: require (or stop requiring) an admin to admit people. */
    setApprovalRequired(required: boolean): Promise<void>;
    /** Call links: lets `jid` in from the waiting room. */
    admit(jid: string): Promise<void>;
    /** Call links: turns `jid` away from the waiting room. */
    deny(jid: string): Promise<void>;
    stats(): CallStats;
    /** Hangs up (leaves, in a group call). Safe to call more than once, also concurrently. */
    hangup(): Promise<void>;
    /** Alias of `hangup()`, for discord.js muscle memory. */
    destroy(): Promise<void>;
    /** @internal A signaling stanza for this call arrived. */
    signal(action: {
        type: string;
        reason?: string;
    }): void;
    /** @internal WhatsApp reported the peer's device ringing. */
    ringing(): void;
    /** @internal The socket closed; the engine is ending every call locally. */
    connectionLost(): void;
    /** @internal Re-reads the engine's phase. */
    refresh(): void;
    private fps;
    /**
     * The engine says the call is over. The reason comes from what we saw: a local hangup, a peer
     * terminate, a closed socket, or a media failure (which arrives on the event stream, so wait for
     * that stream to drain before blaming the peer).
     */
    private endedByEngine;
    private setStatus;
    private end;
    /** Emits join and leave events against the previous roster's connected set. */
    private roster;
    private handle;
    private pumpEvents;
    private pumpAudio;
    private pumpVideo;
}

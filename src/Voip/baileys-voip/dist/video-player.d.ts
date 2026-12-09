import { EventEmitter } from 'node:events';
import { type VideoFrame, type VideoResource } from './video.js';
export declare enum VideoPlayerStatus {
    /** Nothing to play. */
    Idle = "idle",
    /** Waiting for the resource's first frames. */
    Buffering = "buffering",
    Playing = "playing",
    /** Paused by `pause()`. */
    Paused = "paused",
    /** Paused because no call is subscribed (see `behaviors.noSubscriber`). */
    AutoPaused = "autopaused"
}
export type VideoPlayerState = {
    status: VideoPlayerStatus.Idle;
} | {
    status: Exclude<VideoPlayerStatus, VideoPlayerStatus.Idle>;
    resource: VideoResource<unknown>;
};
export interface CreateVideoPlayerOptions {
    behaviors?: {
        /** What to do while no call is subscribed. Defaults to `pause`. */
        noSubscriber?: 'pause' | 'play' | 'stop';
    };
}
/** @internal What a video player needs from a call: somewhere to put an access unit. */
export interface VideoFrameSink {
    /** False while the call is not connected yet; such a call does not count as a subscriber. */
    ready(): boolean;
    writeVideoFrame(frame: VideoFrame): void;
}
/**
 * Plays VideoResources into every call subscribed to it, one access unit per frame interval of the
 * resource.
 *
 * Timestamps are on one 90 kHz clock for the life of the player, so a new resource continues the
 * timeline. Frames are never dropped (a P frame cannot be skipped without breaking the picture);
 * after a stall the clock resyncs instead. A call that becomes ready, and `requestKeyframe()` (the
 * engine's `VideoKeyframeNeeded`), ask the resource for an IDR.
 *
 * Events: `stateChange(oldState, newState)`, one event per status name (`idle`, `playing`, ...)
 * with the same arguments, and `error(error)`.
 */
export declare class VideoPlayer extends EventEmitter {
    private current;
    private readonly sinks;
    private readonly noSubscriber;
    private timer;
    /** A tick is running; a listener it notifies must not start another one inside it. */
    /** The frame read just before a Playing listener paused, delivered first on unpause. */
    private held;
    private ticking;
    private nextTick;
    /** Output clock in 90 kHz ticks. */
    private clock;
    constructor(options?: CreateVideoPlayerOptions);
    get state(): VideoPlayerState;
    /** Calls subscribed to this player that are connected and receiving video. */
    get playable(): number;
    /** Starts `resource`, replacing whatever was playing. */
    play<T>(resource: VideoResource<T>): void;
    pause(): boolean;
    unpause(): boolean;
    /** Stops and goes idle. Returns false when already idle. */
    stop(): boolean;
    /** Asks the playing resource for an IDR. Returns false when it cannot produce one or nothing plays. */
    requestKeyframe(): boolean;
    /** @internal */
    subscribe(sink: VideoFrameSink): void;
    /** @internal */
    unsubscribe(sink: VideoFrameSink): void;
    private setState;
    /** Whether `resource` still plays, after listeners notified of a transition had their say. */
    private isPlaying;
    private start;
    private halt;
    private tick;
    /** Ready sinks; asks for an IDR when one became ready since the last frame. */
    private readySinks;
    private step;
}
export declare function createVideoPlayer(options?: CreateVideoPlayerOptions): VideoPlayer;

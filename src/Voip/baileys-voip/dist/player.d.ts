import { EventEmitter } from 'node:events';
import type { AudioResource } from './resource.js';
export declare enum AudioPlayerStatus {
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
export type AudioPlayerState = {
    status: AudioPlayerStatus.Idle;
} | {
    status: Exclude<AudioPlayerStatus, AudioPlayerStatus.Idle>;
    resource: AudioResource<unknown>;
};
export interface CreateAudioPlayerOptions {
    behaviors?: {
        /** What to do while no call is subscribed. Defaults to `pause`. */
        noSubscriber?: 'pause' | 'play' | 'stop';
    };
}
/** @internal What a player needs from a call: somewhere to put a frame. */
export interface FrameSink {
    /** False while the call is not connected yet; such a call does not count as a subscriber. */
    ready(): boolean;
    writeFrame(frame: Int16Array): void;
}
/**
 * Plays AudioResources into every call subscribed to it, one 60 ms frame at a time.
 *
 * Events: `stateChange(oldState, newState)`, one event per status name (`idle`, `playing`, ...)
 * with the same arguments, and `error(error)`.
 */
export declare class AudioPlayer extends EventEmitter {
    private current;
    private readonly sinks;
    private readonly noSubscriber;
    private timer;
    /** A tick is running; a listener it notifies must not start another one inside it. */
    /** The frame read just before a Playing listener paused, delivered first on unpause. */
    private held;
    private ticking;
    private nextTick;
    constructor(options?: CreateAudioPlayerOptions);
    get state(): AudioPlayerState;
    /** Calls subscribed to this player that are connected and receiving audio. */
    get playable(): number;
    /** Starts `resource`, replacing whatever was playing. */
    play<T>(resource: AudioResource<T>): void;
    pause(): boolean;
    unpause(): boolean;
    /** Stops and goes idle. Returns false when already idle. */
    stop(): boolean;
    /** @internal */
    subscribe(sink: FrameSink): void;
    /** @internal */
    unsubscribe(sink: FrameSink): void;
    private setState;
    /** Whether `resource` still plays, after listeners notified of a transition had their say. */
    private isPlaying;
    private start;
    private halt;
    private tick;
    private step;
}
export declare function createAudioPlayer(options?: CreateAudioPlayerOptions): AudioPlayer;

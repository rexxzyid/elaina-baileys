import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { VideoReceiver, type VideoSubscribeOptions } from './video-receiver.js';
export type EndBehavior = {
    behavior: 'manual';
} | {
    behavior: 'afterSilence';
    durationMs: number;
};
/**
 * Speaking state of the other side: `start(jid)` when audio begins, `end(jid)` after 300 ms of
 * silence.
 */
export declare class SpeakingMap extends EventEmitter {
    /** jid -> time of the last loud frame. */
    readonly users: Map<string, number>;
}
/**
 * Audio and video coming out of a call. Audio is one stream: in a 1:1 call it is `call.peer`, in a
 * group call it is the engine's mix of everyone, also keyed by `call.peer` (`<call-id>@call`), so
 * `subscribe()` without a jid works for both. Video is per sender: `video(jid)`.
 */
export declare class CallReceiver {
    private readonly peer;
    /** Incoming video, per sender. */
    readonly videoReceiver: VideoReceiver;
    readonly speaking: SpeakingMap;
    private readonly streams;
    private lastLoud;
    private closed;
    constructor(peer: () => string, 
    /** Incoming video, per sender. */
    videoReceiver?: VideoReceiver);
    /**
     * Annex-B H.264 from `jid` (a user or device jid; `call.peer` in a 1:1 call), starting on a
     * keyframe. Pipe it into `createVideoFileWriter` or FFmpeg. Ends with the call.
     */
    video(jid?: string, options?: VideoSubscribeOptions): Readable;
    /**
     * PCM (s16le, mono, 16 kHz) from `jid`, or without one the call's audio, which stays attached when
     * `call.peer` changes from the user to the device that answered. The stream ends when the call
     * ends, or after `end.durationMs` of silence with `{ behavior: 'afterSilence' }`.
     */
    subscribe(jid?: string, options?: {
        end?: EndBehavior;
    }): Readable;
    /** @internal One decoded frame from the peer. */
    frame(frame: Int16Array): void;
    /** @internal The call ended. */
    close(): void;
}

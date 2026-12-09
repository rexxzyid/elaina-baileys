import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
/** One access unit of video received in a call, as the engine delivers it. */
export interface ReceivedVideoFrame {
    /** Annex-B access unit. */
    data: Uint8Array;
    keyframe: boolean;
    /** Rotation the sender's camera reported, in degrees clockwise (0, 90, 180 or 270). */
    orientation: number;
    /** Sender's user jid. */
    sender: string;
    /** Sender's device jid. */
    device: string;
    /** 90 kHz RTP timestamp. */
    timestamp: number;
}
export interface VideoSubscribeOptions {
    /**
     * Drop frames until the first keyframe, so a decoder fed from the stream starts on an IDR, and
     * ask the sender for one. Defaults to true.
     */
    waitForKeyframe?: boolean;
}
export interface VideoReceiverOptions {
    /** Asks `jid`'s sender for an IDR (the engine sends a PLI/FIR). */
    requestKeyframe?: (jid: string) => void;
}
/**
 * Video coming out of a call. `subscribe(jid)` (or its alias `video(jid)`) gives an Annex-B H.264
 * byte stream of one sender, ready to pipe into `createVideoFileWriter` or FFmpeg.
 *
 * Events: `frame(frame: ReceivedVideoFrame)` for every access unit received, with its metadata.
 */
export declare class VideoReceiver extends EventEmitter {
    private readonly options;
    private readonly streams;
    private readonly lastKeyframeRequest;
    private closed;
    constructor(options?: VideoReceiverOptions);
    /**
     * Annex-B video from `jid`, a user or device jid. The stream ends when the call ends; destroy it
     * to unsubscribe.
     */
    subscribe(jid: string, options?: VideoSubscribeOptions): Readable;
    /** Alias of `subscribe`. */
    video(jid: string, options?: VideoSubscribeOptions): Readable;
    /** @internal One access unit from the engine. */
    frame(frame: ReceivedVideoFrame): void;
    /** @internal The call ended. */
    close(): void;
    private askForKeyframe;
}

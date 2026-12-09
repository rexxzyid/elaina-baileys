import { type Readable, type Writable } from 'node:stream';
/** RTP clock of video timestamps. */
export declare const VIDEO_CLOCK_RATE = 90000;
/** What the engine sends: H.264 Constrained Baseline, level 3.1. */
export declare const VIDEO_CODEC = "avc1.42E01F";
/** An access unit ready for the engine. */
export interface VideoFrame {
    /** Annex-B access unit (4-byte start codes); an IDR carries its SPS and PPS. */
    data: Buffer;
    keyframe: boolean;
    /** 90 kHz timestamp. Resources count from 0; a VideoPlayer rewrites it onto its own clock. */
    timestamp: number;
    /** Frame duration in 90 kHz ticks. */
    duration: number;
}
export declare enum VideoStreamType {
    /** Anything FFmpeg can read; scaled, padded and re-timed to the resource's size and rate. */
    Arbitrary = "arbitrary",
    /** Raw yuv420p frames of exactly `width` x `height`. Encoded with FFmpeg, nothing decoded. */
    Raw = "raw",
    /**
     * An H.264 Annex-B elementary stream that is already Constrained Baseline. Passed through as is,
     * so `requestKeyframe()` cannot force an IDR.
     */
    H264 = "h264"
}
export interface CreateVideoResourceOptions<T> {
    width: number;
    height: number;
    /** Frames per second. Defaults to 15. */
    fps?: number;
    /** Defaults to `Arbitrary`. */
    inputType?: VideoStreamType;
    /** Target bitrate in bits per second. Defaults to 600 kbit/s. */
    bitrate?: number;
    /** Frames between periodic IDRs. Defaults to 2 seconds' worth. */
    keyframeInterval?: number;
    /**
     * Extra FFmpeg arguments placed before `-i` for `Arbitrary` input, for example `['-f', 'lavfi']`
     * for a filter source, `['-re']` to read a file in real time or `['-stream_loop', '-1']` to loop.
     */
    inputArgs?: string[];
    metadata?: T;
}
/**
 * Video that a VideoPlayer can play: H.264 Constrained Baseline access units pulled one per frame.
 *
 * `Arbitrary` input is decoded by one FFmpeg process to raw frames of the resource's size and rate,
 * and those are encoded by a second FFmpeg (libx264). `requestKeyframe()` ends that encoder and
 * starts a fresh one at the next frame, whose first picture is an IDR with SPS and PPS. The old
 * encoder finishes the frames it holds (`-tune zerolatency`, at most 2 in flight), so no frame is
 * lost, and with at most 4 units queued the IDR is out within 6 frames of the request.
 */
export declare class VideoResource<T = unknown> {
    readonly metadata: T;
    readonly width: number;
    readonly height: number;
    readonly fps: number;
    /** Milliseconds played so far. */
    playbackDuration: number;
    /** Why the input stopped early, when it did (for example FFmpeg missing or a bad file). */
    error: Error | undefined;
    /** Encoders in output order; the head is drained before moving on. */
    private readonly sources;
    private readonly input;
    private readonly frameBytes;
    private readonly encoderArgs;
    private pendingRaw;
    private inputEnded;
    private keyframeWanted;
    private frames;
    private destroyed;
    /** @internal Use `createVideoResource`. */
    constructor(input: Readable, options: {
        width: number;
        height: number;
        fps: number;
        metadata: T;
        encoderArgs?: string[];
    });
    /** True once every frame was read. */
    get ended(): boolean;
    /** True when at least one frame is ready. */
    get readable(): boolean;
    /**
     * Asks for an IDR as soon as possible (the engine's `VideoKeyframeNeeded`). Returns false when
     * the resource cannot produce one on demand (`H264` input) or has ended.
     */
    requestKeyframe(): boolean;
    /** @internal The next access unit, or undefined when none is buffered yet. */
    read(): VideoFrame | undefined;
    /** @internal */
    destroy(): void;
    private readonly fail;
    private spawnEncoder;
    private raw;
    /** Units queued for reading, across encoders. */
    private get queued();
    /**
     * Feeds raw frames to the encoder while little is queued or in flight, and pauses the input
     * otherwise. FFmpeg reads its input ahead, so frames are held back here rather than in the
     * encoder: a frame still here can go to a fresh encoder when an IDR is wanted.
     */
    private readonly flow;
}
/**
 * Creates something a VideoPlayer can play.
 *
 * `input` is a file path, a URL or a readable stream. Everything except `H264` input is encoded to
 * H.264 Constrained Baseline (`avc1.42E01F`) Annex-B at `width` x `height` and `fps`, with an IDR
 * (SPS and PPS included) every `keyframeInterval` frames and on `requestKeyframe()`. Needs FFmpeg
 * with libx264 on PATH, or at `FFMPEG_PATH`.
 */
export declare function createVideoResource<T = undefined>(input: string | Readable, options: CreateVideoResourceOptions<T>): VideoResource<T>;
export interface VideoFileWriterOptions {
    /** Rate FFmpeg assumes for the incoming Annex-B stream. Defaults to 15. */
    fps?: number;
    /**
     * Re-encode instead of copying the H.264 stream into the container. Needed for containers or
     * codecs other than H.264 in MP4/MKV, or to apply `outputArgs` filters. Defaults to false.
     */
    transcode?: boolean;
    /** Extra FFmpeg output arguments, placed before the path. */
    outputArgs?: string[];
}
/** A writable for Annex-B video; `finished` settles once FFmpeg wrote the file. */
export type VideoFileWriter = Writable & {
    finished: Promise<void>;
};
/**
 * Writes an Annex-B H.264 stream (for example `receiver.subscribe(jid)` of a VideoReceiver) to a
 * file with FFmpeg. End the stream to finalise the file.
 */
export declare function createVideoFileWriter(path: string, options?: VideoFileWriterOptions): VideoFileWriter;

import { Readable } from 'node:stream';
export declare enum StreamType {
    /** s16le, mono, 16 kHz. */
    Raw = "raw",
    /** Anything FFmpeg can read (files, URLs, other rates and channel counts). */
    Arbitrary = "arbitrary"
}
export interface CreateAudioResourceOptions<T> {
    /** Defaults to `Arbitrary`, which needs FFmpeg on PATH or at `FFMPEG_PATH`. */
    inputType?: StreamType;
    /** Allows `resource.volume.setVolume()`. */
    inlineVolume?: boolean;
    metadata?: T;
}
/** Audio that an AudioPlayer can play: 60 ms PCM frames pulled on demand. */
export declare class AudioResource<T = unknown> {
    readonly metadata: T;
    /** Milliseconds played so far. */
    playbackDuration: number;
    readonly volume?: {
        volume: number;
        setVolume(volume: number): void;
    };
    private readonly frames;
    private readonly splitter;
    private sourceEnded;
    /** Why the input stopped early, when it did (for example FFmpeg missing or a bad file). */
    error: Error | undefined;
    private readonly stream;
    constructor(stream: Readable, options: {
        inlineVolume?: boolean;
        metadata: T;
    });
    /** True once every frame was read. */
    get ended(): boolean;
    /** True when at least one frame is ready. */
    get readable(): boolean;
    /** @internal The next frame, or undefined when none is buffered yet. */
    read(): Int16Array | undefined;
    /** @internal */
    destroy(): void;
}
/**
 * Creates something an AudioPlayer can play.
 *
 * `input` is a file path, a URL or a readable stream. Raw input must already be s16le, mono,
 * 16 kHz; anything else is decoded with FFmpeg.
 */
export declare function createAudioResource<T = undefined>(input: string | Readable, options?: CreateAudioResourceOptions<T>): AudioResource<T>;

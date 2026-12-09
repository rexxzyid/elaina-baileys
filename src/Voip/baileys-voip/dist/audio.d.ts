/** PCM format at the package boundary: signed 16-bit little-endian, mono, 16 kHz. */
export declare const SAMPLE_RATE = 16000;
/** One engine frame: 60 ms. */
export declare const FRAME_SAMPLES = 960;
export declare const FRAME_MS = 60;
export declare const FRAME_BYTES: number;
/** Root mean square of a frame, 0..1. */
export declare function frameLevel(frame: Int16Array): number;
/** Splits a byte stream of s16le PCM into exact 960-sample frames. */
export declare class FrameSplitter {
    private pending;
    push(chunk: Buffer): Int16Array[];
    /** The remainder, zero-padded to a full frame, or undefined when not even one sample is left. */
    flush(): Int16Array | undefined;
}
export declare function frameToBuffer(frame: Int16Array): Buffer;

/**
 * H.264 Annex-B byte streams: start-code NAL splitting and grouping of NAL units into access units
 * (one coded picture each), as the call engine sends and delivers them.
 */
/** H.264 `nal_unit_type` values this package looks at (ITU-T H.264 table 7-1). */
export declare enum NalUnitType {
    Slice = 1,
    SliceDataA = 2,
    SliceDataB = 3,
    SliceDataC = 4,
    Idr = 5,
    Sei = 6,
    Sps = 7,
    Pps = 8,
    AccessUnitDelimiter = 9,
    EndOfSequence = 10,
    EndOfStream = 11,
    Filler = 12
}
/** One coded picture. */
export interface AccessUnit {
    /** NAL units without start codes, in stream order. */
    nals: Buffer[];
    /** The access unit as Annex-B, every NAL behind a 4-byte start code. */
    data: Buffer;
    /** True when it holds an IDR slice. */
    keyframe: boolean;
}
export declare function nalType(nal: Uint8Array): number;
/** Splits a complete Annex-B buffer into NAL units (start codes removed). Bytes before the first start code are dropped. */
export declare function splitNalUnits(data: Uint8Array): Buffer[];
/** Joins NAL units into Annex-B with 4-byte start codes. */
export declare function joinNalUnits(nals: readonly Uint8Array[]): Buffer;
export interface AnnexBSplitterOptions {
    /**
     * Puts the last seen SPS and PPS in front of an IDR access unit that lacks them, so every
     * keyframe can be decoded on its own. Defaults to true.
     */
    repeatParameterSets?: boolean;
}
/**
 * Streaming Annex-B parser: push arbitrary chunks, get whole access units back.
 *
 * A new access unit starts (H.264 7.4.1.2.3) at an access unit delimiter, SPS, PPS, SEI or
 * NAL types 14 to 18, or at a slice with `first_mb_in_slice == 0`, once the current one holds a
 * slice. Slices of one picture (several per frame with sliced threads) stay together. Pictures in
 * arbitrary slice order are not supported, which Constrained Baseline encoders do not produce.
 */
export declare class AnnexBSplitter {
    private pending;
    /** Offset of the current NAL's payload in `pending`, or -1 before the first start code. */
    private nalStart;
    private scanFrom;
    private current;
    private currentHasSlice;
    private sps;
    private pps;
    private readonly repeatParameterSets;
    constructor(options?: AnnexBSplitterOptions);
    /** Feeds bytes and returns the access units completed by them. */
    push(chunk: Uint8Array): AccessUnit[];
    /** Ends the stream: returns the last NAL's access unit, if any, and resets the splitter. */
    flush(): AccessUnit[];
    /**
     * Whether a NAL whose first bytes are `head` begins a new access unit after the current one. A
     * slice needs two bytes to tell; with fewer it is undecided.
     */
    private startsAccessUnit;
    private nal;
    private emit;
}
/** Splits a complete Annex-B buffer into access units. */
export declare function splitAccessUnits(data: Uint8Array, options?: AnnexBSplitterOptions): AccessUnit[];
/** Profile, constraint flags and level from an SPS, as in an `avc1.PPCCLL` codec string. */
export declare function spsCodec(sps: Uint8Array): {
    profile: number;
    constraints: number;
    level: number;
    codec: string;
};

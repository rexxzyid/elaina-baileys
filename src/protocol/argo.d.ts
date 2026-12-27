/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */

export class ArgoError extends Error {
    code: string;
    constructor(message: string, code?: string);
}

export interface ArgoUserFlags {
    chunks: number[];
    bitLength: number;
}

export interface ArgoHeader {
    inlineEverything: boolean;
    selfDescribing: boolean;
    outOfBandFieldErrors: boolean;
    selfDescribingErrors: boolean;
    nullTerminatedStrings: boolean;
    noDeduplication: boolean;
    hasUserFlags: boolean;
    userFlags?: ArgoUserFlags;
    byteLength: number;
}

export interface ArgoHeaderOptions {
    inlineEverything?: boolean;
    selfDescribing?: boolean;
    outOfBandFieldErrors?: boolean;
    selfDescribingErrors?: boolean;
    nullTerminatedStrings?: boolean;
    noDeduplication?: boolean;
    hasUserFlags?: boolean;
    userFlags?: ArgoUserFlags | number[] | Uint8Array;
}

export type ArgoScalarWireType =
    | { type: 'STRING' }
    | { type: 'BOOLEAN' }
    | { type: 'VARINT' }
    | { type: 'FLOAT64' }
    | { type: 'BYTES' }
    | { type: 'FIXED'; length: number }
    | { type: 'DESC' };

export interface ArgoBlockWireType {
    type: 'BLOCK';
    of: ArgoScalarWireType;
    key: string;
    dedupe: boolean;
}

export interface ArgoNullableWireType {
    type: 'NULLABLE';
    of: ArgoWireType;
}

export interface ArgoArrayWireType {
    type: 'ARRAY';
    of: ArgoWireType;
}

export interface ArgoFieldWireType {
    name: string;
    of: ArgoWireType;
    omittable: boolean;
}

export interface ArgoRecordWireType {
    type: 'RECORD';
    fields: ArgoFieldWireType[];
}

export type ArgoWireType =
    | ArgoScalarWireType
    | ArgoBlockWireType
    | ArgoNullableWireType
    | ArgoArrayWireType
    | ArgoRecordWireType
    | { type: 'ERROR' }
    | { type: 'PATH' }
    | { type: 'EXTENSIONS' };

export interface ArgoSlicedMessage {
    header: ArgoHeader;
    blocks: Buffer[];
    core: Buffer;
}

export interface ArgoDecodeOptions {
    strict?: boolean;
    maxDepth?: number;
}

export declare const ArgoLabel: {
    readonly FALSE: 0;
    readonly TRUE: 1;
    readonly NON_NULL: 0;
    readonly NULL: -1;
    readonly ABSENT: -2;
    readonly ERROR: -3;
    readonly LOWEST_RESERVED: -3;
    readonly BACKREF_OFFSET: -4;
    readonly SELF_DESCRIBING: {
        readonly NULL: -1;
        readonly FALSE: 0;
        readonly TRUE: 1;
        readonly OBJECT: 2;
        readonly LIST: 3;
        readonly STRING: 4;
        readonly BYTES: 5;
        readonly INT: 6;
        readonly FLOAT: 7;
    };
    readonly WIRE_TYPE: {
        readonly STRING: -1;
        readonly BOOLEAN: -2;
        readonly VARINT: -3;
        readonly FLOAT64: -4;
        readonly BYTES: -5;
        readonly FIXED: -6;
        readonly BLOCK: -7;
        readonly NULLABLE: -8;
        readonly ARRAY: -9;
        readonly RECORD: -10;
        readonly DESC: -11;
        readonly ERROR: -12;
        readonly PATH: -13;
        readonly UNION: -14;
        readonly EXTENSIONS: -15;
    };
};

export declare const ArgoWire: {
    readonly string: () => { type: 'STRING' };
    readonly boolean: () => { type: 'BOOLEAN' };
    readonly varint: () => { type: 'VARINT' };
    readonly float64: () => { type: 'FLOAT64' };
    readonly bytes: () => { type: 'BYTES' };
    readonly fixed: (length: number) => { type: 'FIXED'; length: number };
    readonly block: (of: ArgoScalarWireType, key: string, dedupe?: boolean) => ArgoBlockWireType;
    readonly nullable: (of: ArgoWireType) => ArgoNullableWireType;
    readonly array: (of: ArgoWireType) => ArgoArrayWireType;
    readonly field: (name: string, of: ArgoWireType, omittable?: boolean) => ArgoFieldWireType;
    readonly record: (fields: ArgoFieldWireType[]) => ArgoRecordWireType;
    readonly desc: () => { type: 'DESC' };
    readonly error: () => { type: 'ERROR' };
    readonly path: () => { type: 'PATH' };
    readonly extensions: () => { type: 'EXTENSIONS' };
    readonly executionResult: (dataWireType: ArgoWireType) => ArgoRecordWireType;
    readonly deduplicateByDefault: (scalar: ArgoScalarWireType) => boolean;
    readonly isLabeled: (wt: ArgoWireType) => boolean;
};

export function parseArgoHeader(input: Buffer | Uint8Array, offset?: number): ArgoHeader;
export function encodeArgoHeader(options?: ArgoHeaderOptions): Buffer;
export function sliceArgoMessage(input: Buffer | Uint8Array): ArgoSlicedMessage;
export function wirePathToPath(wireType: ArgoWireType, wireSegments: number[]): Array<string | number>;
export function pathToWirePath(wireType: ArgoWireType, pathSegments: Array<string | number>): number[];
export function decodeArgoMessage(input: Buffer | Uint8Array, wireType?: ArgoWireType, options?: ArgoDecodeOptions): any;
export function encodeArgoMessage(value: any, wireType?: ArgoWireType, options?: ArgoHeaderOptions): Buffer;
export function decodeArgoWireType(input: Buffer | Uint8Array): ArgoWireType;
export function decodeArgoWireTypeStore(input: Buffer | Uint8Array): Map<string, ArgoWireType>;
export function encodeArgoWireTypeStore(entries: Map<string, ArgoWireType> | Record<string, ArgoWireType>, options?: ArgoHeaderOptions): Buffer;

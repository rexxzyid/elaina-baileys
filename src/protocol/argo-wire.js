/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */

const MAX_U32 = 0xffffffff;
const MAX_I64 = (1n << 63n) - 1n;
const MIN_I64 = -(1n << 63n);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const VARBIT_LIMIT_BITS = 700;
const MAX_COLLECTION_LENGTH = 1_000_000;

export class ArgoError extends Error {
    constructor(message, code = 'ARGO_DECODE_ERROR') {
        super(message);
        this.name = 'ArgoError';
        this.code = code;
    }
}

export const ArgoLabel = Object.freeze({
    FALSE: 0,
    TRUE: 1,
    NON_NULL: 0,
    NULL: -1,
    ABSENT: -2,
    ERROR: -3,
    LOWEST_RESERVED: -3,
    BACKREF_OFFSET: -4,
    SELF_DESCRIBING: Object.freeze({
        NULL: -1,
        FALSE: 0,
        TRUE: 1,
        OBJECT: 2,
        LIST: 3,
        STRING: 4,
        BYTES: 5,
        INT: 6,
        FLOAT: 7
    }),
    WIRE_TYPE: Object.freeze({
        STRING: -1,
        BOOLEAN: -2,
        VARINT: -3,
        FLOAT64: -4,
        BYTES: -5,
        FIXED: -6,
        BLOCK: -7,
        NULLABLE: -8,
        ARRAY: -9,
        RECORD: -10,
        DESC: -11,
        ERROR: -12,
        PATH: -13,
        UNION: -14,
        EXTENSIONS: -15
    })
});

const SELF_DESCRIBING_BLOCKS = Object.freeze({
    STRING: Object.freeze({ type: 'BLOCK', of: Object.freeze({ type: 'STRING' }), key: 'String', dedupe: true }),
    BYTES: Object.freeze({ type: 'BLOCK', of: Object.freeze({ type: 'BYTES' }), key: 'Bytes', dedupe: true }),
    VARINT: Object.freeze({ type: 'BLOCK', of: Object.freeze({ type: 'VARINT' }), key: 'Int', dedupe: false }),
    FLOAT64: Object.freeze({ type: 'BLOCK', of: Object.freeze({ type: 'FLOAT64' }), key: 'Float', dedupe: false }),
    BOOLEAN: Object.freeze({ type: 'BLOCK', of: Object.freeze({ type: 'BOOLEAN' }), key: 'Boolean', dedupe: false })
});

export const ArgoWire = Object.freeze({
    string: () => ({ type: 'STRING' }),
    boolean: () => ({ type: 'BOOLEAN' }),
    varint: () => ({ type: 'VARINT' }),
    float64: () => ({ type: 'FLOAT64' }),
    bytes: () => ({ type: 'BYTES' }),
    fixed: (length) => {
        if (!Number.isInteger(length) || length < 0 || length > MAX_U32) {
            throw new ArgoError(`invalid fixed length: ${length}`, 'ARGO_SCHEMA_ERROR');
        }
        return { type: 'FIXED', length };
    },
    block: (of, key, dedupe) => {
        if (!of || typeof of !== 'object') {
            throw new ArgoError('block scalar type is required', 'ARGO_SCHEMA_ERROR');
        }
        if (typeof key !== 'string' || !key.length) {
            throw new ArgoError('block key must be a non-empty string', 'ARGO_SCHEMA_ERROR');
        }
        const resolvedDedupe = typeof dedupe === 'boolean' ? dedupe : ArgoWire.deduplicateByDefault(of);
        return { type: 'BLOCK', of, key, dedupe: resolvedDedupe };
    },
    nullable: (of) => ({ type: 'NULLABLE', of }),
    array: (of) => ({ type: 'ARRAY', of }),
    field: (name, of, omittable = false) => ({ name, of, omittable: Boolean(omittable) }),
    record: (fields) => ({ type: 'RECORD', fields }),
    desc: () => ({ type: 'DESC' }),
    error: () => ({ type: 'ERROR' }),
    path: () => ({ type: 'PATH' }),
    extensions: () => ({ type: 'EXTENSIONS' }),
    executionResult: (dataWireType) => ({
        type: 'RECORD',
        fields: [
            { name: 'data', of: dataWireType, omittable: true },
            { name: 'errors', of: { type: 'ARRAY', of: { type: 'ERROR' } }, omittable: true },
            { name: 'extensions', of: { type: 'EXTENSIONS' }, omittable: true }
        ]
    }),
    deduplicateByDefault: (scalar) => scalar?.type === 'STRING' || scalar?.type === 'BYTES',
    isLabeled: (wt) => {
        if (!wt) return false;
        switch (wt.type) {
            case 'STRING':
            case 'BOOLEAN':
            case 'BYTES':
            case 'NULLABLE':
            case 'ARRAY':
                return true;
            case 'BLOCK':
                return ArgoWire.isLabeled(wt.of);
            default:
                return false;
        }
    }
});

let cachedUtf8Decoder = null;
const decodeUtf8Strict = (bytes) => {
    if (!cachedUtf8Decoder) {
        cachedUtf8Decoder = new TextDecoder('utf-8', { fatal: true });
    }
    try {
        return cachedUtf8Decoder.decode(bytes);
    }
    catch {
        throw new ArgoError('invalid UTF-8 bytes in Argo string');
    }
};

const toBuffer = (input) => {
    if (Buffer.isBuffer(input)) return input;
    if (input instanceof Uint8Array) return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
    throw new ArgoError('Argo payload must be a Buffer or Uint8Array');
};

class ByteReader {
    constructor(buffer, offset = 0) {
        this.buf = buffer;
        this.pos = offset;
    }

    get remaining() {
        return this.buf.length - this.pos;
    }

    readZigZagI64() {
        let value = 0n;
        let shift = 0n;
        let count = 0;
        while (this.pos < this.buf.length) {
            const byte = this.buf[this.pos++];
            count++;
            if (count === 10 && (byte & 0xfe) !== 0) {
                throw new ArgoError('varint exceeds 64 bits');
            }
            value |= BigInt(byte & 0x7f) << shift;
            if ((byte & 0x80) === 0) {
                return (value & 1n) ? -((value >> 1n) + 1n) : (value >> 1n);
            }
            shift += 7n;
            if (count >= 10) {
                throw new ArgoError('varint too long');
            }
        }
        throw new ArgoError('truncated varint');
    }

    peekZigZagI64() {
        const saved = this.pos;
        try {
            return { ok: true, value: this.readZigZagI64() };
        }
        catch {
            return { ok: false, value: 0n };
        }
        finally {
            this.pos = saved;
        }
    }

    readLabelNumber() {
        const value = this.readZigZagI64();
        if (value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT) {
            throw new ArgoError('label out of safe integer range');
        }
        return Number(value);
    }

    readVarintValue() {
        const value = this.readZigZagI64();
        if (value <= MAX_SAFE_BIGINT && value >= MIN_SAFE_BIGINT) {
            return Number(value);
        }
        return value;
    }

    readLength() {
        const length = this.readLabelNumber();
        if (length < 0 || length > MAX_U32) {
            throw new ArgoError(`invalid length: ${length}`);
        }
        return length;
    }

    readBytes(length) {
        if (length < 0 || length > this.remaining) {
            throw new ArgoError(`not enough data: need ${length} bytes, have ${this.remaining}`);
        }
        const slice = this.buf.subarray(this.pos, this.pos + length);
        this.pos += length;
        return slice;
    }

    readString(length, nullTerminated) {
        const bytes = this.readBytes(length);
        const text = decodeUtf8Strict(bytes);
        if (nullTerminated) {
            if (this.remaining < 1) {
                throw new ArgoError('missing NUL terminator after Argo string');
            }
            const term = this.buf[this.pos++];
            if (term !== 0) {
                throw new ArgoError(`expected NUL terminator after Argo string, got 0x${term.toString(16)}`);
            }
        }
        return text;
    }

    readFloat64() {
        if (this.remaining < 8) {
            throw new ArgoError('truncated float64');
        }
        const value = this.buf.readDoubleLE(this.pos);
        this.pos += 8;
        return value;
    }
}

const encodeZigZagI64 = (input) => {
    const n = typeof input === 'bigint' ? input : BigInt(input);
    if (n > MAX_I64 || n < MIN_I64) {
        throw new ArgoError(`integer out of i64 range: ${n}`, 'ARGO_ENCODE_ERROR');
    }
    let u = n >= 0n ? (n << 1n) : ((-n << 1n) - 1n);
    const out = [];
    do {
        let byte = Number(u & 0x7fn);
        u >>= 7n;
        if (u !== 0n) byte |= 0x80;
        out.push(byte);
    } while (u !== 0n);
    return Buffer.from(out);
};

const readVarBit = (reader) => {
    const chunks = [];
    let bits = 0;
    while (true) {
        if (reader.remaining < 1) {
            throw new ArgoError('truncated user flags varbit');
        }
        if (bits >= VARBIT_LIMIT_BITS) {
            throw new ArgoError('user flags varbit exceeds limit');
        }
        const byte = reader.buf[reader.pos++];
        chunks.push((byte >> 1) & 0x7f);
        bits += 7;
        if ((byte & 1) === 0) {
            break;
        }
    }
    return { chunks, bitLength: bits };
};

const writeVarBit = (userFlags) => {
    if (!userFlags) return Buffer.alloc(0);
    const chunks = Array.isArray(userFlags)
        ? userFlags
        : (userFlags.chunks ? userFlags.chunks : Array.from(userFlags));
    if (!chunks.length) {
        return Buffer.from([0]);
    }
    if (chunks.length * 7 > VARBIT_LIMIT_BITS) {
        throw new ArgoError('user flags varbit exceeds limit', 'ARGO_ENCODE_ERROR');
    }
    const out = Buffer.alloc(chunks.length);
    for (let i = 0; i < chunks.length; i++) {
        const more = i < chunks.length - 1 ? 1 : 0;
        out[i] = ((chunks[i] & 0x7f) << 1) | more;
    }
    return out;
};

export const parseArgoHeader = (input, offset = 0) => {
    const buf = toBuffer(input);
    if (offset < 0 || offset >= buf.length) {
        throw new ArgoError('empty Argo payload');
    }
    const reader = new ByteReader(buf, offset);
    const flags = reader.buf[reader.pos++];
    if ((flags & 0x80) !== 0) {
        throw new ArgoError(`invalid Argo header reserved bit set (0x${flags.toString(16)})`);
    }
    const hasUserFlags = (flags & 0x40) !== 0;
    const userFlags = hasUserFlags ? readVarBit(reader) : undefined;
    return {
        inlineEverything: (flags & 0x01) !== 0,
        selfDescribing: (flags & 0x02) !== 0,
        outOfBandFieldErrors: (flags & 0x04) !== 0,
        selfDescribingErrors: (flags & 0x08) !== 0,
        nullTerminatedStrings: (flags & 0x10) !== 0,
        noDeduplication: (flags & 0x20) !== 0,
        hasUserFlags,
        userFlags,
        byteLength: reader.pos - offset
    };
};

export const encodeArgoHeader = (options = {}) => {
    const hasUserFlags = Boolean(options.hasUserFlags || options.userFlags);
    let flags = 0;
    if (options.inlineEverything) flags |= 0x01;
    if (options.selfDescribing) flags |= 0x02;
    if (options.outOfBandFieldErrors) flags |= 0x04;
    if (options.selfDescribingErrors) flags |= 0x08;
    if (options.nullTerminatedStrings) flags |= 0x10;
    if (options.noDeduplication) flags |= 0x20;
    if (hasUserFlags) flags |= 0x40;
    const head = Buffer.from([flags]);
    if (!hasUserFlags) return head;
    return Buffer.concat([head, writeVarBit(options.userFlags)]);
};

export const sliceArgoMessage = (input) => {
    const buf = toBuffer(input);
    const header = parseArgoHeader(buf, 0);
    const reader = new ByteReader(buf, header.byteLength);
    if (header.inlineEverything) {
        return {
            header,
            blocks: [],
            core: buf.subarray(reader.pos)
        };
    }
    const segments = [];
    while (reader.remaining > 0) {
        const length = reader.readLength();
        segments.push(reader.readBytes(length));
    }
    if (!segments.length) {
        throw new ArgoError('missing Argo core block');
    }
    const core = segments.pop();
    return { header, blocks: segments, core };
};

export const wirePathToPath = (wireType, wireSegments) => {
    const result = [];
    let current = wireType;
    for (const seg of wireSegments) {
        while (current && (current.type === 'NULLABLE' || current.type === 'BLOCK')) {
            current = current.of;
        }
        if (!current) {
            throw new ArgoError('wire path exceeds schema depth');
        }
        if (current.type === 'ARRAY') {
            if (typeof seg !== 'number' || seg < 0) {
                throw new ArgoError(`invalid array index in wire path: ${seg}`);
            }
            result.push(seg);
            current = current.of;
        }
        else if (current.type === 'RECORD') {
            if (typeof seg !== 'number' || seg < 0 || seg >= current.fields.length) {
                throw new ArgoError(`invalid field index in wire path: ${seg}`);
            }
            const field = current.fields[seg];
            result.push(field.name);
            current = field.of;
        }
        else {
            throw new ArgoError(`cannot traverse wire path through ${current.type}`);
        }
    }
    return result;
};

export const pathToWirePath = (wireType, pathSegments) => {
    const result = [];
    let current = wireType;
    for (const seg of pathSegments) {
        while (current && (current.type === 'NULLABLE' || current.type === 'BLOCK')) {
            current = current.of;
        }
        if (!current) {
            throw new ArgoError('path exceeds schema depth', 'ARGO_ENCODE_ERROR');
        }
        if (current.type === 'ARRAY') {
            if (typeof seg !== 'number' || seg < 0) {
                throw new ArgoError(`expected numeric index for array path segment, got ${seg}`, 'ARGO_ENCODE_ERROR');
            }
            result.push(seg);
            current = current.of;
        }
        else if (current.type === 'RECORD') {
            const index = current.fields.findIndex(field => field.name === seg);
            if (index === -1) {
                throw new ArgoError(`unknown field "${seg}" in path`, 'ARGO_ENCODE_ERROR');
            }
            result.push(index);
            current = current.fields[index].of;
        }
        else {
            throw new ArgoError(`cannot resolve path segment "${seg}" through ${current.type}`, 'ARGO_ENCODE_ERROR');
        }
    }
    return result;
};

export { MAX_U32, MAX_COLLECTION_LENGTH, SELF_DESCRIBING_BLOCKS, ByteReader, encodeZigZagI64, toBuffer };

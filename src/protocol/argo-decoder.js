/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import {
    ArgoError,
    ArgoLabel,
    ArgoWire,
    ByteReader,
    MAX_COLLECTION_LENGTH,
    MAX_U32,
    SELF_DESCRIBING_BLOCKS,
    sliceArgoMessage,
    wirePathToPath
} from './argo-wire.js';

const DEFAULT_MAX_DECODE_DEPTH = 64;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const assertSafeKey = (key) => {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
        throw new ArgoError(`forbidden object key: ${key}`);
    }
};

class BlockDecoder {
    constructor(header, blockWireType, blockBuf) {
        this.header = header;
        this.blockWireType = blockWireType;
        this.scalarType = blockWireType.of.type;
        this.inline = header.inlineEverything || this.scalarType === 'BOOLEAN';
        this.dedupe = !this.inline && Boolean(blockWireType.dedupe) && !header.noDeduplication;
        if (this.dedupe && this.scalarType !== 'STRING' && this.scalarType !== 'BYTES') {
            throw new ArgoError(`scalar type ${this.scalarType} does not support deduplication`);
        }
        this.reader = this.inline ? null : new ByteReader(blockBuf);
        this.references = this.dedupe ? [] : null;
    }

    assertScalar(expected) {
        if (this.scalarType !== expected) {
            throw new ArgoError(`block "${this.blockWireType.key}" type mismatch: expected ${expected}, got ${this.scalarType}`);
        }
    }

    readLabeledFrom(core) {
        const label = core.readLabelNumber();
        if (label < ArgoLabel.LOWEST_RESERVED) {
            if (!this.dedupe) {
                throw new ArgoError(`unexpected backreference ${label} in non-deduplicated block "${this.blockWireType.key}"`);
            }
            const index = -label + ArgoLabel.BACKREF_OFFSET;
            if (index < 0 || index >= this.references.length) {
                throw new ArgoError(`invalid backreference index ${index} in block "${this.blockWireType.key}"`);
            }
            return { backreference: true, value: this.references[index] };
        }
        if (label < 0 || label > MAX_U32) {
            throw new ArgoError(`invalid length label ${label} in block "${this.blockWireType.key}"`);
        }
        return { backreference: false, length: label };
    }

    decodeBoolean(core) {
        this.assertScalar('BOOLEAN');
        const label = core.readLabelNumber();
        if (label === ArgoLabel.FALSE) return false;
        if (label === ArgoLabel.TRUE) return true;
        throw new ArgoError(`invalid boolean label: ${label}`);
    }

    decodeString(core) {
        this.assertScalar('STRING');
        if (this.inline) {
            const length = core.readLength();
            return core.readString(length, this.header.nullTerminatedStrings);
        }
        const entry = this.readLabeledFrom(core);
        if (entry.backreference) return entry.value;
        const value = this.reader.readString(entry.length, this.header.nullTerminatedStrings);
        if (this.dedupe) this.references.push(value);
        return value;
    }

    decodeBytes(core) {
        this.assertScalar('BYTES');
        if (this.inline) {
            const length = core.readLength();
            return Buffer.from(core.readBytes(length));
        }
        const entry = this.readLabeledFrom(core);
        if (entry.backreference) return Buffer.from(entry.value);
        const value = Buffer.from(this.reader.readBytes(entry.length));
        if (this.dedupe) this.references.push(value);
        return Buffer.from(value);
    }

    decodeVarint(core) {
        this.assertScalar('VARINT');
        return this.inline ? core.readVarintValue() : this.reader.readVarintValue();
    }

    decodeFloat64(core) {
        this.assertScalar('FLOAT64');
        return this.inline ? core.readFloat64() : this.reader.readFloat64();
    }

    decodeFixed(core, length) {
        this.assertScalar('FIXED');
        const expectedLen = this.blockWireType.of.length;
        if (expectedLen !== length) {
            throw new ArgoError(`fixed length mismatch: expected ${expectedLen}, got ${length}`);
        }
        return Buffer.from(this.inline ? core.readBytes(length) : this.reader.readBytes(length));
    }
}

class ArgoDecoder {
    constructor(sliced, maxDepth = DEFAULT_MAX_DECODE_DEPTH) {
        this.header = sliced.header;
        this.blockQueue = sliced.blocks;
        this.blockCursor = 0;
        this.core = new ByteReader(sliced.core);
        this.decoders = new Map();
        this.inlineErrors = [];
        this.dataWireType = null;
        this.maxDepth = Number.isInteger(maxDepth) && maxDepth > 0 ? maxDepth : DEFAULT_MAX_DECODE_DEPTH;
        this.depth = 0;
    }

    withDepth(fn) {
        this.depth += 1;
        if (this.depth > this.maxDepth) {
            this.depth -= 1;
            throw new ArgoError(`maximum decode depth exceeded (${this.maxDepth})`);
        }
        try {
            return fn();
        }
        finally {
            this.depth -= 1;
        }
    }

    getBlockDecoder(blockWireType) {
        let decoder = this.decoders.get(blockWireType.key);
        if (!decoder) {
            const isInline = this.header.inlineEverything || blockWireType.of.type === 'BOOLEAN';
            let blockBuf = null;
            if (!isInline) {
                if (this.blockCursor >= this.blockQueue.length) {
                    throw new ArgoError(`no block available for key "${blockWireType.key}"`);
                }
                blockBuf = this.blockQueue[this.blockCursor++];
            }
            decoder = new BlockDecoder(this.header, blockWireType, blockBuf);
            this.decoders.set(blockWireType.key, decoder);
        }
        return decoder;
    }

    decodeBlockString() {
        return this.getBlockDecoder(SELF_DESCRIBING_BLOCKS.STRING).decodeString(this.core);
    }

    decodeBlockBytes() {
        return this.getBlockDecoder(SELF_DESCRIBING_BLOCKS.BYTES).decodeBytes(this.core);
    }

    decodeBlockVarint() {
        return this.getBlockDecoder(SELF_DESCRIBING_BLOCKS.VARINT).decodeVarint(this.core);
    }

    decodeBlockFloat64() {
        return this.getBlockDecoder(SELF_DESCRIBING_BLOCKS.FLOAT64).decodeFloat64(this.core);
    }

    decodeBlockBoolean() {
        return this.getBlockDecoder(SELF_DESCRIBING_BLOCKS.BOOLEAN).decodeBoolean(this.core);
    }

    readNullableTag(isLabeled) {
        if (!isLabeled) {
            const label = this.core.readLabelNumber();
            if (label === ArgoLabel.NULL) return 'null';
            if (label === ArgoLabel.NON_NULL) return 'non_null';
            if (label === ArgoLabel.ERROR) return 'error';
            throw new ArgoError(`invalid nullable label: ${label}`);
        }
        const peek = this.core.peekZigZagI64();
        if (peek.ok && peek.value === BigInt(ArgoLabel.NULL)) {
            this.core.readLabelNumber();
            return 'null';
        }
        if (peek.ok && peek.value === BigInt(ArgoLabel.ERROR)) {
            this.core.readLabelNumber();
            return 'error';
        }
        return 'non_null';
    }

    readOmittableTag(isLabeled) {
        if (!isLabeled) {
            const label = this.core.readLabelNumber();
            if (label === ArgoLabel.ABSENT) return 'absent';
            if (label === ArgoLabel.NON_NULL) return 'non_null';
            throw new ArgoError(`invalid omittable label: ${label}`);
        }
        const peek = this.core.peekZigZagI64();
        if (peek.ok && peek.value === BigInt(ArgoLabel.ABSENT)) {
            this.core.readLabelNumber();
            return 'absent';
        }
        return 'non_null';
    }

    maybeReadSelfDescribingScalarMarker(scalarWireType) {
        if (!this.header.selfDescribing || scalarWireType.type === 'DESC') {
            return;
        }
        if (scalarWireType.type === 'BOOLEAN') {
            const peek = this.core.peekZigZagI64();
            if (!peek.ok || (peek.value !== 0n && peek.value !== 1n)) {
                throw new ArgoError('invalid self-describing boolean label');
            }
            return;
        }
        const label = this.core.readLabelNumber();
        const expected = scalarWireType.type === 'STRING' ? ArgoLabel.SELF_DESCRIBING.STRING
            : scalarWireType.type === 'VARINT' ? ArgoLabel.SELF_DESCRIBING.INT
                : scalarWireType.type === 'FLOAT64' ? ArgoLabel.SELF_DESCRIBING.FLOAT
                    : (scalarWireType.type === 'BYTES' || scalarWireType.type === 'FIXED') ? ArgoLabel.SELF_DESCRIBING.BYTES
                        : null;
        if (label !== expected) {
            throw new ArgoError(`invalid self-describing marker ${label} for ${scalarWireType.type}`);
        }
    }

    decodeScalarWithBlock(blockWireType) {
        const scalar = blockWireType.of;
        if (scalar.type === 'DESC') {
            return this.decodeDesc();
        }
        this.maybeReadSelfDescribingScalarMarker(scalar);
        const decoder = this.getBlockDecoder(blockWireType);
        switch (scalar.type) {
            case 'STRING': return decoder.decodeString(this.core);
            case 'BYTES': return decoder.decodeBytes(this.core);
            case 'BOOLEAN': return decoder.decodeBoolean(this.core);
            case 'VARINT': return decoder.decodeVarint(this.core);
            case 'FLOAT64': return decoder.decodeFloat64(this.core);
            case 'FIXED': return decoder.decodeFixed(this.core, scalar.length);
            default:
                throw new ArgoError(`unsupported scalar wire type: ${scalar.type}`);
        }
    }

    decodeScalar(wt) {
        if (wt.type === 'DESC') return this.decodeDesc();
        this.maybeReadSelfDescribingScalarMarker(wt);
        switch (wt.type) {
            case 'STRING': return this.decodeBlockString();
            case 'BYTES': return this.decodeBlockBytes();
            case 'BOOLEAN': return this.decodeBlockBoolean();
            case 'VARINT': return this.decodeBlockVarint();
            case 'FLOAT64': return this.decodeBlockFloat64();
            case 'FIXED': return Buffer.from(this.core.readBytes(wt.length));
            default:
                throw new ArgoError(`unsupported scalar wire type: ${wt.type}`);
        }
    }

    decodeDesc() {
        return this.withDepth(() => this._decodeDesc());
    }

    _decodeDesc() {
        const label = this.core.readLabelNumber();
        switch (label) {
            case ArgoLabel.SELF_DESCRIBING.NULL:
                return null;
            case ArgoLabel.SELF_DESCRIBING.FALSE:
                return false;
            case ArgoLabel.SELF_DESCRIBING.TRUE:
                return true;
            case ArgoLabel.SELF_DESCRIBING.OBJECT: {
                const length = this.core.readLength();
                if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`object too large: ${length}`);
                const obj = {};
                for (let i = 0; i < length; i++) {
                    const key = this.decodeBlockString();
                    assertSafeKey(key);
                    obj[key] = this.decodeDesc();
                }
                return obj;
            }
            case ArgoLabel.SELF_DESCRIBING.LIST: {
                const length = this.core.readLength();
                if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`list too large: ${length}`);
                const list = new Array(length);
                for (let i = 0; i < length; i++) {
                    list[i] = this.decodeDesc();
                }
                return list;
            }
            case ArgoLabel.SELF_DESCRIBING.STRING:
                return this.decodeBlockString();
            case ArgoLabel.SELF_DESCRIBING.BYTES:
                return this.decodeBlockBytes();
            case ArgoLabel.SELF_DESCRIBING.INT:
                return this.decodeBlockVarint();
            case ArgoLabel.SELF_DESCRIBING.FLOAT:
                return this.decodeBlockFloat64();
            default:
                throw new ArgoError(`unknown self-describing type marker: ${label}`);
        }
    }

    decodeExtensions() {
        return this.withDepth(() => this._decodeExtensions());
    }

    _decodeExtensions() {
        const label = this.core.readLabelNumber();
        if (label !== ArgoLabel.SELF_DESCRIBING.OBJECT) {
            throw new ArgoError(`invalid extensions marker: ${label}`);
        }
        const length = this.core.readLength();
        if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`extensions too large: ${length}`);
        const obj = {};
        for (let i = 0; i < length; i++) {
            const key = this.decodeBlockString();
            assertSafeKey(key);
            obj[key] = this.decodeDesc();
        }
        return obj;
    }

    decodeSelfDescribingPath() {
        const label = this.core.readLabelNumber();
        if (label !== ArgoLabel.SELF_DESCRIBING.LIST) {
            throw new ArgoError(`invalid self-describing path marker: ${label}`);
        }
        const length = this.core.readLength();
        if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`path too large: ${length}`);
        const segments = new Array(length);
        for (let i = 0; i < length; i++) {
            const segLabel = this.core.readLabelNumber();
            if (segLabel === ArgoLabel.SELF_DESCRIBING.INT) {
                segments[i] = this.decodeBlockVarint();
            }
            else if (segLabel === ArgoLabel.SELF_DESCRIBING.STRING) {
                segments[i] = this.decodeBlockString();
            }
            else {
                throw new ArgoError(`invalid path segment marker: ${segLabel}`);
            }
        }
        return segments;
    }

    decodePath(baseWireType) {
        if (this.header.selfDescribing) {
            return this.decodeSelfDescribingPath();
        }
        const length = this.core.readLength();
        if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`wire path too large: ${length}`);
        const wireSegments = new Array(length);
        for (let i = 0; i < length; i++) {
            wireSegments[i] = this.decodeBlockVarint();
        }
        if (!baseWireType) {
            return wireSegments;
        }
        return wirePathToPath(baseWireType, wireSegments);
    }

    decodeSelfDescribingError() {
        return this.withDepth(() => this._decodeSelfDescribingError());
    }

    _decodeSelfDescribingError() {
        const label = this.core.readLabelNumber();
        if (label !== ArgoLabel.SELF_DESCRIBING.OBJECT) {
            throw new ArgoError(`invalid self-describing error marker: ${label}`);
        }
        const length = this.core.readLength();
        if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`error object too large: ${length}`);
        const err = {};
        for (let i = 0; i < length; i++) {
            const key = this.decodeBlockString();
            assertSafeKey(key);
            if (Object.hasOwn(err, key)) throw new ArgoError(`duplicate error field: ${key}`);
            if (key === 'message') {
                const ml = this.core.readLabelNumber();
                if (ml !== ArgoLabel.SELF_DESCRIBING.STRING) throw new ArgoError(`invalid error message marker: ${ml}`);
                err.message = this.decodeBlockString();
            }
            else if (key === 'locations') {
                const ll = this.core.readLabelNumber();
                if (ll !== ArgoLabel.SELF_DESCRIBING.LIST) throw new ArgoError(`invalid error locations marker: ${ll}`);
                const count = this.core.readLength();
                if (count > MAX_COLLECTION_LENGTH) throw new ArgoError(`locations too large: ${count}`);
                const locations = new Array(count);
                for (let j = 0; j < count; j++) {
                    const objMarker = this.core.readLabelNumber();
                    if (objMarker !== ArgoLabel.SELF_DESCRIBING.OBJECT) throw new ArgoError(`invalid location marker: ${objMarker}`);
                    const fieldCount = this.core.readLength();
                    if (fieldCount > MAX_COLLECTION_LENGTH) throw new ArgoError(`location object too large: ${fieldCount}`);
                    const loc = {};
                    for (let k = 0; k < fieldCount; k++) {
                        const lk = this.decodeBlockString();
                        assertSafeKey(lk);
                        const vl = this.core.readLabelNumber();
                        if (vl !== ArgoLabel.SELF_DESCRIBING.INT) throw new ArgoError(`invalid location int marker: ${vl}`);
                        loc[lk] = this.decodeBlockVarint();
                    }
                    locations[j] = loc;
                }
                err.locations = locations;
            }
            else if (key === 'path') {
                err.path = this.decodeSelfDescribingPath();
            }
            else if (key === 'extensions') {
                err.extensions = this.decodeExtensions();
            }
            else {
                err[key] = this.decodeDesc();
            }
        }
        if (typeof err.message !== 'string') {
            throw new ArgoError('missing required message field in Argo error');
        }
        return err;
    }

    decodeError(baseWireType) {
        if (this.header.selfDescribing || this.header.selfDescribingErrors) {
            return this.decodeSelfDescribingError();
        }
        const message = this.decodeBlockString();
        const err = { message };
        if (this.readOmittableTag(true) === 'non_null') {
            const count = this.core.readLength();
            if (count > MAX_COLLECTION_LENGTH) throw new ArgoError(`locations too large: ${count}`);
            const locations = new Array(count);
            for (let i = 0; i < count; i++) {
                const line = this.decodeBlockVarint();
                const column = this.decodeBlockVarint();
                locations[i] = { line, column };
            }
            err.locations = locations;
        }
        if (this.readOmittableTag(true) === 'non_null') {
            err.path = this.decodePath(baseWireType);
        }
        if (this.readOmittableTag(false) === 'non_null') {
            err.extensions = this.decodeExtensions();
        }
        return err;
    }

    decodeValue(wt, pathPrefix = []) {
        return this.withDepth(() => this._decodeValue(wt, pathPrefix));
    }

    _decodeValue(wt, pathPrefix = []) {
        switch (wt.type) {
            case 'BLOCK':
                return this.decodeScalarWithBlock(wt);
            case 'STRING':
            case 'BYTES':
            case 'BOOLEAN':
            case 'VARINT':
            case 'FLOAT64':
            case 'FIXED':
                return this.decodeScalar(wt);
            case 'DESC':
                return this.decodeDesc();
            case 'ERROR':
                return this.decodeError(this.dataWireType);
            case 'PATH':
                return this.decodePath(this.dataWireType);
            case 'EXTENSIONS':
                return this.decodeExtensions();
            case 'NULLABLE': {
                const isLabeled = this.header.selfDescribing ? true : ArgoWire.isLabeled(wt.of);
                const tag = this.readNullableTag(isLabeled);
                if (tag === 'null') return null;
                if (tag === 'error') {
                    if (this.header.selfDescribing) {
                        throw new ArgoError('inline error label is invalid in self-describing mode');
                    }
                    if (!this.header.outOfBandFieldErrors) {
                        const count = this.core.readLength();
                        if (count > MAX_COLLECTION_LENGTH) throw new ArgoError(`field errors too large: ${count}`);
                        for (let i = 0; i < count; i++) {
                            const fieldErr = this.decodeError(wt.of);
                            if (pathPrefix.length) {
                                fieldErr.path = fieldErr.path ? [...pathPrefix, ...fieldErr.path] : [...pathPrefix];
                            }
                            this.inlineErrors.push(fieldErr);
                        }
                    }
                    return null;
                }
                return this.decodeValue(wt.of, pathPrefix);
            }
            case 'ARRAY': {
                if (this.header.selfDescribing) {
                    const marker = this.core.readLabelNumber();
                    if (marker !== ArgoLabel.SELF_DESCRIBING.LIST) {
                        throw new ArgoError(`invalid self-describing array marker: ${marker}`);
                    }
                }
                const length = this.core.readLength();
                if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`array too large: ${length}`);
                const items = new Array(length);
                for (let i = 0; i < length; i++) {
                    items[i] = this.decodeValue(wt.of, [...pathPrefix, i]);
                }
                return items;
            }
            case 'RECORD': {
                if (this.header.selfDescribing) {
                    const marker = this.core.readLabelNumber();
                    if (marker !== ArgoLabel.SELF_DESCRIBING.OBJECT) {
                        throw new ArgoError(`invalid self-describing record marker: ${marker}`);
                    }
                    const length = this.core.readLength();
                    if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`record too large: ${length}`);
                    const fieldMap = new Map(wt.fields.map(field => [field.name, field]));
                    const obj = {};
                    const seen = new Set();
                    for (let i = 0; i < length; i++) {
                        const name = this.decodeBlockString();
                        assertSafeKey(name);
                        if (seen.has(name)) throw new ArgoError(`duplicate field in self-describing record: ${name}`);
                        const spec = fieldMap.get(name);
                        if (!spec) throw new ArgoError(`unknown field in self-describing record: ${name}`);
                        seen.add(name);
                        const isExecData = pathPrefix.length === 0 && name === 'data' && this.dataWireType === spec.of && wt.fields.some(f => f.name === 'errors');
                        const nextPath = isExecData ? [] : [...pathPrefix, name];
                        obj[name] = this.decodeValue(spec.of, nextPath);
                    }
                    for (const field of wt.fields) {
                        if (!field.omittable && !seen.has(field.name)) {
                            throw new ArgoError(`missing required field in self-describing record: ${field.name}`);
                        }
                    }
                    return obj;
                }
                const obj = {};
                for (const field of wt.fields) {
                    assertSafeKey(field.name);
                    if (field.omittable) {
                        const tag = this.readOmittableTag(ArgoWire.isLabeled(field.of));
                        if (tag === 'absent') {
                            continue;
                        }
                    }
                    const isExecData = pathPrefix.length === 0 && field.name === 'data' && this.dataWireType === field.of && wt.fields.some(f => f.name === 'errors');
                    const nextPath = isExecData ? [] : [...pathPrefix, field.name];
                    obj[field.name] = this.decodeValue(field.of, nextPath);
                }
                return obj;
            }
            default:
                throw new ArgoError(`unsupported wire type: ${wt.type}`);
        }
    }

    assertConsumed() {
        if (this.core.remaining !== 0) {
            throw new ArgoError(`unconsumed core bytes: ${this.core.remaining}`);
        }
        if (!this.header.inlineEverything && this.blockCursor !== this.blockQueue.length) {
            throw new ArgoError(`unconsumed Argo blocks: ${this.blockQueue.length - this.blockCursor}`);
        }
        for (const [key, decoder] of this.decoders) {
            if (decoder.reader && decoder.reader.remaining !== 0) {
                throw new ArgoError(`unconsumed bytes in block "${key}": ${decoder.reader.remaining}`);
            }
        }
    }
}

export const decodeArgoMessage = (input, wireType, options = {}) => {
    const strict = options.strict !== false;
    const sliced = sliceArgoMessage(input);
    const decoder = new ArgoDecoder(sliced, options.maxDepth);
    if (wireType?.type === 'RECORD') {
        const dataField = wireType.fields.find(field => field.name === 'data');
        decoder.dataWireType = dataField ? dataField.of : wireType;
    }
    let result;
    if (!wireType) {
        if (!sliced.header.selfDescribing) {
            throw new ArgoError('wireType schema is required for non-self-describing Argo message');
        }
        result = decoder.decodeDesc();
    }
    else {
        result = decoder.decodeValue(wireType);
    }
    if (strict) {
        decoder.assertConsumed();
    }
    if (decoder.inlineErrors.length && result && typeof result === 'object' && !Array.isArray(result)) {
        result.errors = Array.isArray(result.errors)
            ? [...result.errors, ...decoder.inlineErrors]
            : decoder.inlineErrors;
    }
    return result;
};

const decodeScalarWireTypeNode = (decoder) => {
    const label = decoder.core.readLabelNumber();
    switch (label) {
        case ArgoLabel.WIRE_TYPE.STRING: return ArgoWire.string();
        case ArgoLabel.WIRE_TYPE.BOOLEAN: return ArgoWire.boolean();
        case ArgoLabel.WIRE_TYPE.VARINT: return ArgoWire.varint();
        case ArgoLabel.WIRE_TYPE.FLOAT64: return ArgoWire.float64();
        case ArgoLabel.WIRE_TYPE.BYTES: return ArgoWire.bytes();
        case ArgoLabel.WIRE_TYPE.FIXED: return ArgoWire.fixed(decoder.core.readLength());
        case ArgoLabel.WIRE_TYPE.DESC: return ArgoWire.desc();
        default:
            throw new ArgoError(`invalid scalar wire type marker: ${label}`);
    }
};

const decodeWireTypeNode = (decoder) => decoder.withDepth(() => _decodeWireTypeNode(decoder));

const _decodeWireTypeNode = (decoder) => {
    const label = decoder.core.readLabelNumber();
    switch (label) {
        case ArgoLabel.WIRE_TYPE.STRING: return ArgoWire.string();
        case ArgoLabel.WIRE_TYPE.BOOLEAN: return ArgoWire.boolean();
        case ArgoLabel.WIRE_TYPE.VARINT: return ArgoWire.varint();
        case ArgoLabel.WIRE_TYPE.FLOAT64: return ArgoWire.float64();
        case ArgoLabel.WIRE_TYPE.BYTES: return ArgoWire.bytes();
        case ArgoLabel.WIRE_TYPE.FIXED: return ArgoWire.fixed(decoder.core.readLength());
        case ArgoLabel.WIRE_TYPE.BLOCK: {
            const of = decodeScalarWireTypeNode(decoder);
            const key = decoder.decodeBlockString();
            const dedupe = decoder.decodeBlockBoolean();
            return ArgoWire.block(of, key, dedupe);
        }
        case ArgoLabel.WIRE_TYPE.NULLABLE:
            return ArgoWire.nullable(decodeWireTypeNode(decoder));
        case ArgoLabel.WIRE_TYPE.ARRAY:
            return ArgoWire.array(decodeWireTypeNode(decoder));
        case ArgoLabel.WIRE_TYPE.RECORD: {
            const length = decoder.core.readLength();
            if (length > MAX_COLLECTION_LENGTH) throw new ArgoError(`record wire type too large: ${length}`);
            const fields = new Array(length);
            for (let i = 0; i < length; i++) {
                const name = decoder.decodeBlockString();
                const of = decodeWireTypeNode(decoder);
                const omittable = decoder.decodeBlockBoolean();
                fields[i] = ArgoWire.field(name, of, omittable);
            }
            return ArgoWire.record(fields);
        }
        case ArgoLabel.WIRE_TYPE.DESC: return ArgoWire.desc();
        case ArgoLabel.WIRE_TYPE.ERROR: return ArgoWire.error();
        case ArgoLabel.WIRE_TYPE.EXTENSIONS: return ArgoWire.extensions();
        case ArgoLabel.WIRE_TYPE.PATH: return ArgoWire.path();
        default:
            throw new ArgoError(`invalid wire type marker: ${label}`);
    }
};

export const decodeArgoWireType = (input) => {
    const sliced = sliceArgoMessage(input);
    const decoder = new ArgoDecoder(sliced);
    const wireType = decodeWireTypeNode(decoder);
    decoder.assertConsumed();
    return wireType;
};

export const decodeArgoWireTypeStore = (input) => {
    const sliced = sliceArgoMessage(input);
    const decoder = new ArgoDecoder(sliced);
    const marker = decoder.core.readLabelNumber();
    if (marker !== ArgoLabel.SELF_DESCRIBING.OBJECT) {
        throw new ArgoError(`invalid wire type store marker: ${marker}`);
    }
    const count = decoder.core.readLength();
    if (count > MAX_COLLECTION_LENGTH) {
        throw new ArgoError(`wire type store too large: ${count}`);
    }
    const store = new Map();
    for (let i = 0; i < count; i++) {
        const name = decoder.decodeBlockString();
        const wireType = decodeWireTypeNode(decoder);
        store.set(name, wireType);
    }
    decoder.assertConsumed();
    return store;
};

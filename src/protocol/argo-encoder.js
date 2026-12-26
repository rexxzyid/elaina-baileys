/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import {
    ArgoError,
    ArgoLabel,
    ArgoWire,
    SELF_DESCRIBING_BLOCKS,
    encodeArgoHeader,
    encodeZigZagI64,
    pathToWirePath,
    toBuffer
} from './argo-wire.js';

class BlockEncoder {
    constructor(header, blockWireType) {
        this.header = header;
        this.blockWireType = blockWireType;
        this.scalarType = blockWireType.of.type;
        this.inline = header.inlineEverything || this.scalarType === 'BOOLEAN';
        this.dedupe = !this.inline && Boolean(blockWireType.dedupe) && !header.noDeduplication;
        this.chunks = [];
        this.references = this.dedupe ? new Map() : null;
    }

    encodeBoolean(coreChunks, value) {
        coreChunks.push(encodeZigZagI64(value ? ArgoLabel.TRUE : ArgoLabel.FALSE));
    }

    encodeString(coreChunks, value) {
        const text = String(value);
        const bytes = Buffer.from(text, 'utf8');
        if (this.inline) {
            coreChunks.push(encodeZigZagI64(bytes.length));
            coreChunks.push(bytes);
            if (this.header.nullTerminatedStrings) coreChunks.push(Buffer.from([0]));
            return;
        }
        if (this.dedupe) {
            const existing = this.references.get(text);
            if (existing !== undefined) {
                coreChunks.push(encodeZigZagI64(ArgoLabel.BACKREF_OFFSET - existing));
                return;
            }
            this.references.set(text, this.references.size);
        }
        coreChunks.push(encodeZigZagI64(bytes.length));
        this.chunks.push(bytes);
        if (this.header.nullTerminatedStrings) this.chunks.push(Buffer.from([0]));
    }

    encodeBytes(coreChunks, value) {
        const bytes = toBuffer(value);
        if (this.inline) {
            coreChunks.push(encodeZigZagI64(bytes.length));
            coreChunks.push(bytes);
            return;
        }
        if (this.dedupe) {
            const key = bytes.toString('latin1');
            const existing = this.references.get(key);
            if (existing !== undefined) {
                coreChunks.push(encodeZigZagI64(ArgoLabel.BACKREF_OFFSET - existing));
                return;
            }
            this.references.set(key, this.references.size);
        }
        coreChunks.push(encodeZigZagI64(bytes.length));
        this.chunks.push(bytes);
    }

    encodeVarint(coreChunks, value) {
        const encoded = encodeZigZagI64(value);
        if (this.inline) coreChunks.push(encoded);
        else this.chunks.push(encoded);
    }

    encodeFloat64(coreChunks, value) {
        const buf = Buffer.alloc(8);
        buf.writeDoubleLE(Number(value), 0);
        if (this.inline) coreChunks.push(buf);
        else this.chunks.push(buf);
    }

    encodeFixed(coreChunks, value, length) {
        const bytes = toBuffer(value);
        if (bytes.length !== length) {
            throw new ArgoError(`expected fixed length ${length}, got ${bytes.length}`, 'ARGO_ENCODE_ERROR');
        }
        if (this.inline) coreChunks.push(bytes);
        else this.chunks.push(bytes);
    }
}

class ArgoEncoder {
    constructor(options = {}) {
        this.header = {
            inlineEverything: Boolean(options.inlineEverything),
            selfDescribing: Boolean(options.selfDescribing),
            outOfBandFieldErrors: Boolean(options.outOfBandFieldErrors),
            selfDescribingErrors: Boolean(options.selfDescribingErrors),
            nullTerminatedStrings: Boolean(options.nullTerminatedStrings),
            noDeduplication: Boolean(options.noDeduplication),
            hasUserFlags: Boolean(options.hasUserFlags || options.userFlags),
            userFlags: options.userFlags
        };
        this.core = [];
        this.blockOrder = [];
        this.blocks = new Map();
        this.dataWireType = null;
    }

    getBlock(blockWireType) {
        let block = this.blocks.get(blockWireType.key);
        if (!block) {
            block = new BlockEncoder(this.header, blockWireType);
            this.blocks.set(blockWireType.key, block);
            if (!block.inline) {
                this.blockOrder.push(block);
            }
        }
        return block;
    }

    writeLabel(n) {
        this.core.push(encodeZigZagI64(n));
    }

    writeBlockString(value) {
        this.getBlock(SELF_DESCRIBING_BLOCKS.STRING).encodeString(this.core, value);
    }

    writeBlockBytes(value) {
        this.getBlock(SELF_DESCRIBING_BLOCKS.BYTES).encodeBytes(this.core, value);
    }

    writeBlockVarint(value) {
        this.getBlock(SELF_DESCRIBING_BLOCKS.VARINT).encodeVarint(this.core, value);
    }

    writeBlockFloat64(value) {
        this.getBlock(SELF_DESCRIBING_BLOCKS.FLOAT64).encodeFloat64(this.core, value);
    }

    writeBlockBoolean(value) {
        this.getBlock(SELF_DESCRIBING_BLOCKS.BOOLEAN).encodeBoolean(this.core, value);
    }

    maybeWriteSelfDescribingScalarMarker(scalarWireType) {
        if (!this.header.selfDescribing || scalarWireType.type === 'DESC' || scalarWireType.type === 'BOOLEAN') {
            return;
        }
        const marker = scalarWireType.type === 'STRING' ? ArgoLabel.SELF_DESCRIBING.STRING
            : scalarWireType.type === 'VARINT' ? ArgoLabel.SELF_DESCRIBING.INT
                : scalarWireType.type === 'FLOAT64' ? ArgoLabel.SELF_DESCRIBING.FLOAT
                    : (scalarWireType.type === 'BYTES' || scalarWireType.type === 'FIXED') ? ArgoLabel.SELF_DESCRIBING.BYTES
                        : null;
        if (marker !== null) this.writeLabel(marker);
    }

    encodeDesc(value) {
        if (value === null || value === undefined) {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.NULL);
            return;
        }
        if (typeof value === 'boolean') {
            this.writeLabel(value ? ArgoLabel.SELF_DESCRIBING.TRUE : ArgoLabel.SELF_DESCRIBING.FALSE);
            return;
        }
        if (typeof value === 'string') {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.STRING);
            this.writeBlockString(value);
            return;
        }
        if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.BYTES);
            this.writeBlockBytes(value);
            return;
        }
        if (typeof value === 'bigint' || (typeof value === 'number' && Number.isInteger(value))) {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.INT);
            this.writeBlockVarint(value);
            return;
        }
        if (typeof value === 'number') {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.FLOAT);
            this.writeBlockFloat64(value);
            return;
        }
        if (Array.isArray(value)) {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.LIST);
            this.writeLabel(value.length);
            for (const item of value) this.encodeDesc(item);
            return;
        }
        if (typeof value === 'object') {
            const entries = Object.entries(value).filter(([, v]) => v !== undefined);
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.OBJECT);
            this.writeLabel(entries.length);
            for (const [k, v] of entries) {
                this.writeBlockString(k);
                this.encodeDesc(v);
            }
            return;
        }
        throw new ArgoError(`unsupported self-describing value: ${typeof value}`, 'ARGO_ENCODE_ERROR');
    }

    encodeExtensions(value) {
        const entries = Object.entries(value || {}).filter(([, v]) => v !== undefined);
        this.writeLabel(ArgoLabel.SELF_DESCRIBING.OBJECT);
        this.writeLabel(entries.length);
        for (const [k, v] of entries) {
            this.writeBlockString(k);
            this.encodeDesc(v);
        }
    }

    encodePath(segments, baseWireType) {
        if (this.header.selfDescribing) {
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.LIST);
            this.writeLabel(segments.length);
            for (const seg of segments) {
                if (typeof seg === 'number') {
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.INT);
                    this.writeBlockVarint(seg);
                }
                else {
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.STRING);
                    this.writeBlockString(String(seg));
                }
            }
            return;
        }
        const wireSegments = baseWireType ? pathToWirePath(baseWireType, segments) : segments;
        this.writeLabel(wireSegments.length);
        for (const seg of wireSegments) {
            this.writeBlockVarint(seg);
        }
    }

    encodeError(err, baseWireType) {
        if (this.header.selfDescribing || this.header.selfDescribingErrors) {
            const fields = [['message', err.message]];
            if (err.locations) fields.push(['locations', err.locations]);
            if (err.path) fields.push(['path', err.path]);
            if (err.extensions) fields.push(['extensions', err.extensions]);
            this.writeLabel(ArgoLabel.SELF_DESCRIBING.OBJECT);
            this.writeLabel(fields.length);
            for (const [k, v] of fields) {
                this.writeBlockString(k);
                if (k === 'message') {
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.STRING);
                    this.writeBlockString(v);
                }
                else if (k === 'locations') {
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.LIST);
                    this.writeLabel(v.length);
                    for (const loc of v) {
                        this.writeLabel(ArgoLabel.SELF_DESCRIBING.OBJECT);
                        this.writeLabel(2);
                        this.writeBlockString('line');
                        this.writeLabel(ArgoLabel.SELF_DESCRIBING.INT);
                        this.writeBlockVarint(loc.line);
                        this.writeBlockString('column');
                        this.writeLabel(ArgoLabel.SELF_DESCRIBING.INT);
                        this.writeBlockVarint(loc.column);
                    }
                }
                else if (k === 'path') {
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.LIST);
                    this.writeLabel(v.length);
                    for (const seg of v) {
                        if (typeof seg === 'number') {
                            this.writeLabel(ArgoLabel.SELF_DESCRIBING.INT);
                            this.writeBlockVarint(seg);
                        }
                        else {
                            this.writeLabel(ArgoLabel.SELF_DESCRIBING.STRING);
                            this.writeBlockString(String(seg));
                        }
                    }
                }
                else if (k === 'extensions') {
                    this.encodeExtensions(v);
                }
            }
            return;
        }
        this.writeBlockString(err.message);
        if (err.locations) {
            this.writeLabel(err.locations.length);
            for (const loc of err.locations) {
                this.writeBlockVarint(loc.line);
                this.writeBlockVarint(loc.column);
            }
        }
        else {
            this.writeLabel(ArgoLabel.ABSENT);
        }
        if (err.path) {
            this.encodePath(err.path, baseWireType);
        }
        else {
            this.writeLabel(ArgoLabel.ABSENT);
        }
        if (err.extensions) {
            this.writeLabel(ArgoLabel.NON_NULL);
            this.encodeExtensions(err.extensions);
        }
        else {
            this.writeLabel(ArgoLabel.ABSENT);
        }
    }

    encodeValue(value, wt) {
        switch (wt.type) {
            case 'BLOCK': {
                if (wt.of.type === 'DESC') {
                    this.encodeDesc(value);
                    return;
                }
                this.maybeWriteSelfDescribingScalarMarker(wt.of);
                const block = this.getBlock(wt);
                switch (wt.of.type) {
                    case 'STRING': block.encodeString(this.core, value); return;
                    case 'BYTES': block.encodeBytes(this.core, value); return;
                    case 'BOOLEAN': block.encodeBoolean(this.core, value); return;
                    case 'VARINT': block.encodeVarint(this.core, value); return;
                    case 'FLOAT64': block.encodeFloat64(this.core, value); return;
                    case 'FIXED': block.encodeFixed(this.core, value, wt.of.length); return;
                    default: throw new ArgoError(`unsupported block scalar: ${wt.of.type}`, 'ARGO_ENCODE_ERROR');
                }
            }
            case 'STRING':
                this.maybeWriteSelfDescribingScalarMarker(wt);
                this.writeBlockString(value);
                return;
            case 'BYTES':
                this.maybeWriteSelfDescribingScalarMarker(wt);
                this.writeBlockBytes(value);
                return;
            case 'BOOLEAN':
                this.writeBlockBoolean(value);
                return;
            case 'VARINT':
                this.maybeWriteSelfDescribingScalarMarker(wt);
                this.writeBlockVarint(value);
                return;
            case 'FLOAT64':
                this.maybeWriteSelfDescribingScalarMarker(wt);
                this.writeBlockFloat64(value);
                return;
            case 'FIXED': {
                this.maybeWriteSelfDescribingScalarMarker(wt);
                const bytes = toBuffer(value);
                if (bytes.length !== wt.length) {
                    throw new ArgoError(`expected fixed length ${wt.length}, got ${bytes.length}`, 'ARGO_ENCODE_ERROR');
                }
                this.core.push(bytes);
                return;
            }
            case 'DESC':
                this.encodeDesc(value);
                return;
            case 'ERROR':
                this.encodeError(value, this.dataWireType);
                return;
            case 'PATH':
                this.encodePath(value, this.dataWireType);
                return;
            case 'EXTENSIONS':
                this.encodeExtensions(value);
                return;
            case 'NULLABLE': {
                if (value && typeof value === 'object' && value.__argoFieldErrors) {
                    this.writeLabel(ArgoLabel.ERROR);
                    if (!this.header.outOfBandFieldErrors) {
                        const list = value.__argoFieldErrors;
                        this.writeLabel(list.length);
                        for (const err of list) {
                            this.encodeError(err, wt.of);
                        }
                    }
                    return;
                }
                if (value === null || value === undefined) {
                    this.writeLabel(ArgoLabel.NULL);
                    return;
                }
                if (!this.header.selfDescribing && !ArgoWire.isLabeled(wt.of)) {
                    this.writeLabel(ArgoLabel.NON_NULL);
                }
                this.encodeValue(value, wt.of);
                return;
            }
            case 'ARRAY': {
                if (this.header.selfDescribing) {
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.LIST);
                }
                this.writeLabel(value.length);
                for (const item of value) {
                    this.encodeValue(item, wt.of);
                }
                return;
            }
            case 'RECORD': {
                if (this.header.selfDescribing) {
                    const present = wt.fields.filter(field => value != null && Object.prototype.hasOwnProperty.call(value, field.name) && value[field.name] !== undefined);
                    this.writeLabel(ArgoLabel.SELF_DESCRIBING.OBJECT);
                    this.writeLabel(present.length);
                    for (const field of present) {
                        this.writeBlockString(field.name);
                        this.encodeValue(value[field.name], field.of);
                    }
                    return;
                }
                for (const field of wt.fields) {
                    const hasField = value != null && Object.prototype.hasOwnProperty.call(value, field.name) && value[field.name] !== undefined;
                    if (field.omittable) {
                        if (!hasField) {
                            this.writeLabel(ArgoLabel.ABSENT);
                            continue;
                        }
                        if (!ArgoWire.isLabeled(field.of)) {
                            this.writeLabel(ArgoLabel.NON_NULL);
                        }
                    }
                    this.encodeValue(value[field.name], field.of);
                }
                return;
            }
            default:
                throw new ArgoError(`unsupported wire type: ${wt.type}`, 'ARGO_ENCODE_ERROR');
        }
    }

    encodeWireTypeNode(wt) {
        switch (wt.type) {
            case 'STRING': this.writeLabel(ArgoLabel.WIRE_TYPE.STRING); return;
            case 'BOOLEAN': this.writeLabel(ArgoLabel.WIRE_TYPE.BOOLEAN); return;
            case 'VARINT': this.writeLabel(ArgoLabel.WIRE_TYPE.VARINT); return;
            case 'FLOAT64': this.writeLabel(ArgoLabel.WIRE_TYPE.FLOAT64); return;
            case 'BYTES': this.writeLabel(ArgoLabel.WIRE_TYPE.BYTES); return;
            case 'FIXED':
                this.writeLabel(ArgoLabel.WIRE_TYPE.FIXED);
                this.writeLabel(wt.length);
                return;
            case 'BLOCK':
                this.writeLabel(ArgoLabel.WIRE_TYPE.BLOCK);
                this.encodeWireTypeNode(wt.of);
                this.writeBlockString(wt.key);
                this.writeBlockBoolean(Boolean(wt.dedupe));
                return;
            case 'NULLABLE':
                this.writeLabel(ArgoLabel.WIRE_TYPE.NULLABLE);
                this.encodeWireTypeNode(wt.of);
                return;
            case 'ARRAY':
                this.writeLabel(ArgoLabel.WIRE_TYPE.ARRAY);
                this.encodeWireTypeNode(wt.of);
                return;
            case 'RECORD':
                this.writeLabel(ArgoLabel.WIRE_TYPE.RECORD);
                this.writeLabel(wt.fields.length);
                for (const field of wt.fields) {
                    this.writeBlockString(field.name);
                    this.encodeWireTypeNode(field.of);
                    this.writeBlockBoolean(Boolean(field.omittable));
                }
                return;
            case 'DESC': this.writeLabel(ArgoLabel.WIRE_TYPE.DESC); return;
            case 'ERROR': this.writeLabel(ArgoLabel.WIRE_TYPE.ERROR); return;
            case 'PATH': this.writeLabel(ArgoLabel.WIRE_TYPE.PATH); return;
            case 'EXTENSIONS': this.writeLabel(ArgoLabel.WIRE_TYPE.EXTENSIONS); return;
            default:
                throw new ArgoError(`unsupported wire type for encoding: ${wt.type}`, 'ARGO_ENCODE_ERROR');
        }
    }

    finish() {
        const parts = [encodeArgoHeader(this.header)];
        const coreBuf = Buffer.concat(this.core);
        if (this.header.inlineEverything) {
            parts.push(coreBuf);
            return Buffer.concat(parts);
        }
        for (const block of this.blockOrder) {
            const buf = Buffer.concat(block.chunks);
            parts.push(encodeZigZagI64(buf.length));
            parts.push(buf);
        }
        parts.push(encodeZigZagI64(coreBuf.length));
        parts.push(coreBuf);
        return Buffer.concat(parts);
    }
}

export const encodeArgoMessage = (value, wireType, options = {}) => {
    const encoder = new ArgoEncoder(options);
    if (wireType?.type === 'RECORD') {
        const dataField = wireType.fields.find(field => field.name === 'data');
        encoder.dataWireType = dataField ? dataField.of : wireType;
    }
    if (!wireType) {
        if (!encoder.header.selfDescribing) {
            throw new ArgoError('wireType schema is required unless selfDescribing is true', 'ARGO_ENCODE_ERROR');
        }
        encoder.encodeDesc(value);
    }
    else {
        encoder.encodeValue(value, wireType);
    }
    return encoder.finish();
};

export const encodeArgoWireTypeStore = (entries, options = {}) => {
    const list = entries instanceof Map ? [...entries.entries()] : Object.entries(entries);
    const encoder = new ArgoEncoder(options);
    encoder.writeLabel(ArgoLabel.SELF_DESCRIBING.OBJECT);
    encoder.writeLabel(list.length);
    for (const [name, wireType] of list) {
        encoder.writeBlockString(name);
        encoder.encodeWireTypeNode(wireType);
    }
    return encoder.finish();
};

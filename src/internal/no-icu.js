const invalidUtf8 = () => {
    const error = new TypeError('The encoded data was not valid for encoding utf-8');
    error.code = 'ERR_ENCODING_INVALID_ENCODED_DATA';
    return error;
};

const toBytes = input => {
    if (input === undefined) {
        return new Uint8Array(0);
    }
    if (input instanceof Uint8Array) {
        return input;
    }
    if (ArrayBuffer.isView(input)) {
        return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    if (input instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && input instanceof SharedArrayBuffer)) {
        return new Uint8Array(input);
    }
    throw new TypeError('The "input" argument must be an instance of ArrayBuffer or ArrayBufferView');
};

const validateUtf8 = (bytes, final) => {
    let index = 0;
    while (index < bytes.length) {
        const first = bytes[index];
        if (first <= 0x7f) {
            index += 1;
            continue;
        }
        let needed;
        let min;
        if (first >= 0xc2 && first <= 0xdf) {
            needed = 1;
            min = 0x80;
        }
        else if (first >= 0xe0 && first <= 0xef) {
            needed = 2;
            min = 0x800;
        }
        else if (first >= 0xf0 && first <= 0xf4) {
            needed = 3;
            min = 0x10000;
        }
        else {
            throw invalidUtf8();
        }
        if (bytes.length - index < needed + 1) {
            if (final) {
                throw invalidUtf8();
            }
            return bytes.slice(index);
        }
        let codePoint = first & (0xff >> (needed + 2));
        for (let offset = 1; offset <= needed; offset++) {
            const byte = bytes[index + offset];
            if ((byte & 0xc0) !== 0x80) {
                throw invalidUtf8();
            }
            codePoint = (codePoint << 6) | (byte & 0x3f);
        }
        if (codePoint < min || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
            throw invalidUtf8();
        }
        index += needed + 1;
    }
    return new Uint8Array(0);
};

export const patchTextDecoderForNoIcu = (scope = globalThis, versions = process.versions) => {
    if (versions?.icu || typeof scope.TextDecoder !== 'function') {
        return false;
    }
    const NativeTextDecoder = scope.TextDecoder;
    if (NativeTextDecoder.__elainaNoIcuSafe) {
        return false;
    }
    const SafeTextDecoder = class TextDecoder extends NativeTextDecoder {
        #requestedFatal = false;
        #validateFatal = false;
        #pendingBytes = new Uint8Array(0);

        constructor(label = 'utf-8', options = {}) {
            const requestedFatal = Boolean(options && typeof options === 'object' && options.fatal);
            let nativeSupportsFatal = true;
            if (requestedFatal) {
                try {
                    super(label, options);
                }
                catch (error) {
                    if (error?.code !== 'ERR_NO_ICU') {
                        throw error;
                    }
                    nativeSupportsFatal = false;
                    const safeOptions = { ...options };
                    delete safeOptions.fatal;
                    super(label, safeOptions);
                }
            }
            else {
                super(label, options);
            }
            this.#requestedFatal = requestedFatal;
            this.#validateFatal = requestedFatal && !nativeSupportsFatal;
        }

        get fatal() {
            return this.#requestedFatal;
        }

        decode(input, options) {
            if (this.#validateFatal && this.encoding === 'utf-8') {
                const stream = Boolean(options && typeof options === 'object' && options.stream);
                const bytes = toBytes(input);
                const combined = new Uint8Array(this.#pendingBytes.length + bytes.length);
                combined.set(this.#pendingBytes, 0);
                combined.set(bytes, this.#pendingBytes.length);
                this.#pendingBytes = validateUtf8(combined, !stream);
            }
            return super.decode(input, options);
        }
    };
    Object.defineProperty(SafeTextDecoder, '__elainaNoIcuSafe', { value: true });
    scope.TextDecoder = SafeTextDecoder;
    return true;
};

patchTextDecoderForNoIcu();

export const patchTextDecoderForNoIcu = (scope = globalThis, versions = process.versions) => {
    if (versions?.icu || typeof scope.TextDecoder !== 'function') {
        return false;
    }
    const NativeTextDecoder = scope.TextDecoder;
    if (NativeTextDecoder.__elainaNoIcuSafe) {
        return false;
    }
    const SafeTextDecoder = function TextDecoder(label, options) {
        let safeOptions = options;
        if (options && typeof options === 'object' && options.fatal) {
            safeOptions = { ...options };
            delete safeOptions.fatal;
        }
        return new NativeTextDecoder(label, safeOptions);
    };
    SafeTextDecoder.prototype = NativeTextDecoder.prototype;
    Object.setPrototypeOf(SafeTextDecoder, NativeTextDecoder);
    Object.defineProperty(SafeTextDecoder, '__elainaNoIcuSafe', { value: true });
    scope.TextDecoder = SafeTextDecoder;
    return true;
};

patchTextDecoderForNoIcu();

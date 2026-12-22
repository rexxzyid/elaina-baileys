import test from 'node:test';
import assert from 'node:assert/strict';
import { patchTextDecoderForNoIcu } from '../src/internal/no-icu.js';

test('patchTextDecoderForNoIcu membuang opsi fatal saat ICU tidak ada', () => {
    class FakeDecoder {
        constructor(label = 'utf-8', options = {}) {
            if (options?.fatal) {
                const error = new Error('The "fatal" option is only supported in builds that have ICU.');
                error.code = 'ERR_NO_ICU';
                throw error;
            }
            this.encoding = label;
            this.options = options;
        }
        decode(input) {
            return input ? Buffer.from(input).toString('utf8') : '';
        }
    }
    const scope = { TextDecoder: FakeDecoder };
    assert.equal(patchTextDecoderForNoIcu(scope, {}), true);
    assert.equal(patchTextDecoderForNoIcu(scope, {}), false);
    const decoder = new scope.TextDecoder('utf-8', { ignoreBOM: true, fatal: true });
    assert.equal(decoder.encoding, 'utf-8');
    assert.equal(decoder.options.fatal, undefined);
    assert.equal(decoder.options.ignoreBOM, true);
    assert.equal(decoder.decode(Buffer.from('halo')), 'halo');
});

test('patchTextDecoderForNoIcu tidak mengganti TextDecoder saat ICU tersedia', () => {
    class NativeDecoder {}
    const scope = { TextDecoder: NativeDecoder };
    assert.equal(patchTextDecoderForNoIcu(scope, { icu: '75.1' }), false);
    assert.equal(scope.TextDecoder, NativeDecoder);
});

test('patchTextDecoderForNoIcu mempertahankan instanceof dan fatal', () => {
    class FakeDecoder {
        constructor(label = 'utf-8', options = {}) {
            if (options?.fatal) {
                const error = new Error('The "fatal" option is only supported in builds that have ICU.');
                error.code = 'ERR_NO_ICU';
                throw error;
            }
            this.encoding = label;
            this.options = options;
        }
        decode(input) {
            return input ? Buffer.from(input).toString('utf8') : '';
        }
    }
    const scope = { TextDecoder: FakeDecoder };
    assert.equal(patchTextDecoderForNoIcu(scope, {}), true);
    const decoder = new scope.TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    assert.equal(decoder instanceof scope.TextDecoder, true);
    assert.equal(decoder instanceof FakeDecoder, true);
    assert.equal(decoder.constructor, scope.TextDecoder);
    assert.equal(decoder.fatal, true);
    assert.equal(decoder.options.fatal, undefined);
    assert.equal(decoder.options.ignoreBOM, true);
    assert.equal(decoder.decode(Buffer.from('halo')), 'halo');
    assert.throws(() => decoder.decode(Buffer.from([0xff])), { name: 'TypeError', code: 'ERR_ENCODING_INVALID_ENCODED_DATA' });
    assert.throws(() => decoder.decode(Buffer.from([0xed, 0xa0, 0x80])), TypeError);
    const streamed = new scope.TextDecoder('utf-8', { fatal: true });
    streamed.decode(Buffer.from([0xe2, 0x82]), { stream: true });
    streamed.decode(Buffer.from([0xac]));
    const truncated = new scope.TextDecoder('utf-8', { fatal: true });
    truncated.decode(Buffer.from([0xe2, 0x82]), { stream: true });
    assert.throws(() => truncated.decode(), TypeError);
});

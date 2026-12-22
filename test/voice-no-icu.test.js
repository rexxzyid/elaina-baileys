import test from 'node:test';
import assert from 'node:assert/strict';
import { matchVoiceWakePhrase, normalizeVoiceText } from '../src/media/voice.js';
import { buildStartupBanner } from '../src/banner.js';

test('normalizeVoiceText tidak bergantung pada Unicode property escape', () => {
    assert.equal(normalizeVoiceText('Halo, ÉLÉNA!! 123'), 'halo elena 123');
    assert.equal(normalizeVoiceText('  satu---dua__tiga  '), 'satu dua tiga');
    assert.equal(normalizeVoiceText('naïve café'), 'naive cafe');
    assert.equal(matchVoiceWakePhrase('ok Eléna nyalakan lampu', ['elena'])?.phrase, 'elena');
});

test('normalizeVoiceText tetap jalan tanpa String.normalize', () => {
    const original = String.prototype.normalize;
    try {
        String.prototype.normalize = undefined;
        assert.equal(normalizeVoiceText('ÉLÉNA'), 'elena');
    }
    finally {
        String.prototype.normalize = original;
    }
});

test('normalizeVoiceText mempertahankan Armenian dan menangani tanda baca serta harakat', () => {
    assert.equal(normalizeVoiceText('ՀԱՅԵՐԵՆ'), 'հայերեն');
    assert.equal(normalizeVoiceText('مرحبا،عالم'), 'مرحبا عالم');
    assert.equal(normalizeVoiceText('2×3=6'), '2 3 6');
    assert.equal(normalizeVoiceText('مَرْحَبًا يَا صَدِيقِي'), 'مرحبا يا صديقي');
    assert.equal(matchVoiceWakePhrase('مرحبا يا صديقي', ['مَرْحَبًا'])?.normalizedPhrase, 'مرحبا');
});

test('buildStartupBanner tetap jalan tanpa Intl', () => {
    const original = globalThis.Intl;
    try {
        delete globalThis.Intl;
        const banner = buildStartupBanner({ color: false });
        assert.match(banner, /TZ=system/);
    }
    finally {
        globalThis.Intl = original;
    }
});

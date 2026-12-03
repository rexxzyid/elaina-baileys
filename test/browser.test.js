import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Browsers, sanitizeBrowser } from '../src/Utils/browser-utils.js';

const assertValidTuple = (tuple, os) => {
    assert.ok(Array.isArray(tuple), `expected a tuple, got ${typeof tuple}`);
    assert.equal(tuple.length, 3);
    assert.equal(tuple[0], os);
    assert.equal(tuple[1], 'Chrome');
    assert.equal(typeof tuple[2], 'string');
    assert.ok(tuple[2].trim(), 'version must not be empty');
    assert.match(tuple[2], /^[A-Za-z0-9]/, 'version must be a concrete value');
};

test('browser factories return valid, consistent tuples', () => {
    assertValidTuple(Browsers.ubuntu('Chrome'), 'Ubuntu');
    assertValidTuple(Browsers.android('Chrome'), 'Android');
    assertValidTuple(Browsers.macOS('Chrome'), 'Mac OS');
    assertValidTuple(Browsers.windows('Chrome'), 'Windows');
    assertValidTuple(Browsers.baileys('Chrome'), 'Baileys');
    assertValidTuple(Browsers.appropriate('Chrome'), Browsers.appropriate('Chrome')[0]);
});

test('invalid browser names fall back to the appropriate Chrome tuple', () => {
    const fallback = Browsers.appropriate('Chrome');
    for (const factory of ['ubuntu', 'android', 'macOS', 'windows', 'baileys']) {
        for (const invalid of ['', '   ', '\n', null, undefined, 42, {}, []]) {
            assert.deepEqual(Browsers[factory](invalid), fallback, `${factory}(${String(invalid)})`);
        }
    }
});

test('invalid explicit versions fall back to the appropriate Chrome tuple', () => {
    const fallback = Browsers.appropriate('Chrome');
    for (const factory of ['ubuntu', 'android', 'macOS', 'windows', 'baileys']) {
        for (const invalid of ['', '   ', 42, {}, []]) {
            assert.deepEqual(Browsers[factory]('Chrome', invalid), fallback, `${factory}('Chrome', ${String(invalid)})`);
        }
    }
});

test('socket browser configuration is repaired instead of throwing', () => {
    const fallback = Browsers.appropriate('Chrome');
    assert.deepEqual(sanitizeBrowser(undefined), fallback);
    assert.deepEqual(sanitizeBrowser(null), fallback);
    assert.deepEqual(sanitizeBrowser('Chrome'), fallback);
    assert.deepEqual(sanitizeBrowser([]), fallback);
    assert.deepEqual(sanitizeBrowser(['Windows']), fallback);
    assert.deepEqual(sanitizeBrowser(['Windows', '', '10.0']), fallback);
    assert.deepEqual(sanitizeBrowser(['Windows', 'Chrome', '']), fallback);

    const configured = ['Windows', 'Edge', '10.0.22631'];
    assert.deepEqual(sanitizeBrowser(configured), configured);
});

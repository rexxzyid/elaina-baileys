import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const snapshotPath = new URL('./public-api.snapshot.json', import.meta.url);

test('public API surface matches the frozen snapshot', async () => {
    const expected = JSON.parse(await readFile(snapshotPath, 'utf8'));
    const api = await import('../src/index.js');
    const actual = Object.keys(api).sort();
    assert.deepEqual(actual, expected);
});

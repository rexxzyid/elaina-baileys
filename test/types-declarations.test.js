import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const srcRoot = new URL('../src/', import.meta.url);
const read = path => readFile(new URL(path, srcRoot), 'utf8');

const REQUIRED_TYPES = [
    'AuthenticationCreds',
    'AuthenticationState',
    'SignalDataTypeMap',
    'SignalKeyStore',
    'GroupMetadata',
    'WAMessage',
];

const ISSUE_FILES = [
    'Auth.d.ts',
    'Bussines.d.ts',
    'Call.d.ts',
    'Contact.d.ts',
    'Events.d.ts',
    'Product.d.ts',
    'Signal.d.ts',
    'Socket.d.ts',
    'USync.d.ts',
];

test('type declaration modules are not empty stubs', async () => {
    for (const file of ISSUE_FILES) {
        const source = await read(`Types/${file}`);
        const code = source.replace(/\/\*[\s\S]*?\*\//g, '').trim();
        assert.notEqual(code, '', `${file} is empty`);
        assert.notEqual(code, 'export {};', `${file} is still an empty stub`);
        assert.doesNotMatch(code, /^export \{\};\s*$/, `${file} is still an empty stub`);
    }
});

test('defaults type declarations declare viewOnce once with export', async () => {
    const defaults = await read('Defaults/index.d.ts');
    const matches = defaults.match(/^\s*(?:export\s+let\s+)?viewOnce:/gm) ?? [];
    assert.equal(matches.length, 1);
    assert.match(matches[0], /export\s+let/);
});

test('package root re-exports the public type modules', async () => {
    const root = await read('index.d.ts');
    assert.match(root, /export \* from "\.\/Types\/index\.js";/);

    const types = await read('Types/index.d.ts');
    for (const module of ['Auth', 'GroupMetadata', 'Message', 'Socket', 'Events']) {
        assert.match(types, new RegExp(`export \\* from './${module}\\.js';`));
    }

    const allDeclarations = (await Promise.all([
        read('Types/index.d.ts'),
        ...(await readdir(new URL('Types/', srcRoot)))
            .filter(file => file.endsWith('.d.ts'))
            .map(file => read(`Types/${file}`)),
    ])).join('\n');

    for (const type of REQUIRED_TYPES) {
        assert.match(allDeclarations, new RegExp(`\\b${type}\\b`), `missing ${type}`);
    }
});

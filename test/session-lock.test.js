import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { acquireSessionLock } from '../src/Utils/session-lock.js';

const withTempDir = async work => {
    const dir = await mkdtemp(join(tmpdir(), 'elaina-session-lock-'));
    try {
        await work(dir);
    }
    finally {
        await rm(dir, { recursive: true, force: true });
    }
};

test('session lock is reentrant in one process and releases cleanly', async () => {
    await withTempDir(async dir => {
        const path = join(dir, '.session.lock');
        const first = acquireSessionLock(path);
        const second = acquireSessionLock(path);
        first();
        assert.equal(JSON.parse(await readFile(path, 'utf8')).pid, process.pid);
        second();
        await assert.rejects(() => readFile(path), error => error?.code === 'ENOENT');
    });
});

test('session lock replaces an owner whose process is gone', async () => {
    await withTempDir(async dir => {
        const path = join(dir, '.session.lock');
        await writeFile(path, JSON.stringify({ pid: 2147483647, hostname: hostname(), token: 'dead' }));
        const release = acquireSessionLock(path);
        const owner = JSON.parse(await readFile(path, 'utf8'));
        assert.equal(owner.pid, process.pid);
        release();
    });
});

test('session lock reclaims a same-process lock that stopped heartbeating', async () => {
    await withTempDir(async dir => {
        const path = join(dir, '.session.lock');
        await writeFile(path, JSON.stringify({ pid: process.pid, hostname: hostname(), token: 'orphan' }));
        const old = new Date(Date.now() - 10 * 60 * 1000);
        await utimes(path, old, old);
        const release = acquireSessionLock(path);
        const owner = JSON.parse(await readFile(path, 'utf8'));
        assert.notEqual(owner.token, 'orphan');
        release();
    });
});

test('session lock is released on normal process exit', async () => {
    await withTempDir(async dir => {
        const path = join(dir, '.session.lock');
        const modulePath = fileURLToPath(new URL('../src/Utils/session-lock.js', import.meta.url));
        const childCode = `import { acquireSessionLock } from ${JSON.stringify(pathToFileURL(modulePath).href)}; acquireSessionLock(${JSON.stringify(path)}); console.log('locked'); setTimeout(() => process.exit(0), 20)`;
        const child = spawn(process.execPath, ['--input-type=module', '-e', childCode], { stdio: ['ignore', 'pipe', 'pipe'] });
        const exited = new Promise(resolve => child.once('exit', resolve));
        await new Promise((resolve, reject) => {
            child.stdout.once('data', data => String(data).includes('locked') ? resolve() : reject(new Error(String(data))));
            child.once('error', reject);
        });
        await exited;
        await assert.rejects(() => readFile(path), error => error?.code === 'ENOENT');
    });
});

test('session lock is exclusive across processes and reclaims a killed owner', async () => {
    await withTempDir(async dir => {
        const path = join(dir, '.session.lock');
        const modulePath = fileURLToPath(new URL('../src/Utils/session-lock.js', import.meta.url));
        const childCode = `import { acquireSessionLock } from ${JSON.stringify(pathToFileURL(modulePath).href)}; acquireSessionLock(${JSON.stringify(path)}); console.log('locked'); setInterval(() => {}, 1000)`;
        const child = spawn(process.execPath, ['--input-type=module', '-e', childCode], { stdio: ['ignore', 'pipe', 'pipe'] });
        const exited = new Promise(resolve => child.once('exit', resolve));
        await new Promise((resolve, reject) => {
            child.stdout.once('data', data => String(data).includes('locked') ? resolve() : reject(new Error(String(data))));
            child.once('error', reject);
            child.once('exit', code => reject(new Error(`child exited early with ${code}`)));
        });
        try {
            assert.throws(() => acquireSessionLock(path), /already in use/);
        }
        finally {
            child.kill('SIGKILL');
            await exited;
        }
        const release = acquireSessionLock(path);
        release();
    });
});

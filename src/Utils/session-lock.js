/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { closeSync, openSync, readFileSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'fs';
import { hostname } from 'os';
import { resolve } from 'path';

const LOCK_STALE_MS = 120000;
const LOCK_HEARTBEAT_MS = 30000;
const held = new Map();

const readOwner = path => {
    try {
        return JSON.parse(readFileSync(path, 'utf8'));
    }
    catch {
        return null;
    }
};

const processAlive = pid => {
    if (!Number.isInteger(pid) || pid <= 0) {
        return false;
    }
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        return error?.code === 'EPERM';
    }
};

const lockAge = path => {
    try {
        return Date.now() - statSync(path).mtimeMs;
    }
    catch {
        return Infinity;
    }
};

const staleLock = (path, owner) => {
    if (!owner) {
        return lockAge(path) > LOCK_STALE_MS;
    }
    if (owner.hostname === hostname()) {
        return !processAlive(owner.pid) || lockAge(path) > LOCK_STALE_MS;
    }
    return lockAge(path) > LOCK_STALE_MS;
};

const createLock = (path, owner) => {
    const descriptor = openSync(path, 'wx', 0o600);
    try {
        writeFileSync(descriptor, JSON.stringify(owner));
    }
    finally {
        closeSync(descriptor);
    }
};

const releaseEntry = (path, entry) => {
    entry.count--;
    if (entry.count > 0) {
        return;
    }
    held.delete(path);
    clearInterval(entry.heartbeat);
    const current = readOwner(path);
    if (current?.token !== entry.owner.token) {
        return;
    }
    try {
        unlinkSync(path);
    }
    catch (error) {
        if (error?.code !== 'ENOENT') {
            throw error;
        }
    }
};
const releaseAllLocks = () => {
    for (const [path, entry] of held) {
        clearInterval(entry.heartbeat);
        const current = readOwner(path);
        if (current?.token !== entry.owner.token) {
            continue;
        }
        try {
            unlinkSync(path);
        }
        catch { }
    }
    held.clear();
};
let exitHookInstalled = false;

export const acquireSessionLock = inputPath => {
    const path = resolve(inputPath);
    const active = held.get(path);
    if (active) {
        active.count++;
        let released = false;
        return () => {
            if (released) {
                return;
            }
            released = true;
            releaseEntry(path, active);
        };
    }
    const owner = {
        pid: process.pid,
        hostname: hostname(),
        token: randomBytes(12).toString('hex'),
        createdAt: new Date().toISOString()
    };
    let acquired = false;
    for (let attempt = 0; attempt < 4 && !acquired; attempt++) {
        try {
            createLock(path, owner);
            acquired = true;
        }
        catch (error) {
            if (error?.code !== 'EEXIST') {
                throw error;
            }
            const current = readOwner(path);
            if (!staleLock(path, current)) {
                throw new Boom(`Session folder is already in use${current?.pid ? ` by PID ${current.pid}` : ''}`, {
                    statusCode: 409,
                    data: { lockPath: path, owner: current }
                });
            }
            try {
                unlinkSync(path);
            }
            catch (unlinkError) {
                if (unlinkError?.code !== 'ENOENT') {
                    throw unlinkError;
                }
            }
        }
    }
    if (!acquired) {
        throw new Boom('Could not acquire the session folder lock', {
            statusCode: 409,
            data: { lockPath: path }
        });
    }
    if (!exitHookInstalled) {
        process.once('exit', releaseAllLocks);
        exitHookInstalled = true;
    }
    const heartbeat = setInterval(() => {
        const current = readOwner(path);
        if (current?.token !== owner.token) {
            clearInterval(heartbeat);
            return;
        }
        try {
            utimesSync(path, new Date(), new Date());
        }
        catch { }
    }, LOCK_HEARTBEAT_MS);
    heartbeat.unref?.();
    const entry = { owner, count: 1, heartbeat };
    held.set(path, entry);
    let released = false;
    return () => {
        if (released) {
            return;
        }
        released = true;
        releaseEntry(path, entry);
    };
};

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import fs from 'fs/promises';
import path from 'path';
import {
    checkIfRegistered,
    fetchWaVersion,
    compareVersions,
    adoptCanonicalNumber as adoptStoreCanonicalNumber
} from './registration.js';

export const checkSessionAlive = async (store, options = {}) => {
    if (!store) throw new Boom('No session store given', { statusCode: 400 });
    try {
        const result = await checkIfRegistered(store, options);
        const status = result?.status || result?.reason || null;
        const canonical = result?.login ? String(result.login).replace(/\D/g, '') : null;
        const current = String(store.phoneNumber || '');
        return {
            alive: status === 'ok',
            status,
            canonical,
            current,
            mismatch: Boolean(canonical && canonical !== current),
            raw: result
        };
    }
    catch (error) {
        return { alive: false, status: null, canonical: null, current: String(store.phoneNumber || ''), mismatch: false, raw: null, error: error?.message || String(error) };
    }
};

export const adoptCanonicalNumber = async (store, canonical, options = {}) => {
    let target = canonical ? String(canonical).replace(/\D/g, '') : null;
    let probe = null;
    if (!target) {
        probe = options.probe || await checkSessionAlive(store, options);
        if (!probe.canonical || !probe.mismatch) {
            throw new Boom('adoptCanonicalNumber: no canonical number to adopt', { statusCode: 409, data: probe });
        }
        target = probe.canonical;
    }
    if (!target) throw new Boom('adoptCanonicalNumber: no number given', { statusCode: 400 });
    const current = String(store.phoneNumber || '');
    if (current === target) {
        return { renamed: false, phoneNumber: current, from: current, to: target };
    }
    const result = adoptStoreCanonicalNumber(store, { login: target });
    store.phoneKey = target;
    return { renamed: true, phoneNumber: target, from: current, to: target, result };
};

export const refreshSessionVersion = async (store, options = {}) => {
    const device = store?.device;
    const before = store?.version;
    const resolved = await fetchWaVersion(device, { ...options, version: options.version });
    const olderThanStored = !options.version && before && compareVersions(resolved, before) < 0;
    if (olderThanStored) {
        return { before, after: before, candidate: resolved, changed: false, keptNewer: true };
    }
    const changed = resolved !== before;
    if (changed) store.version = resolved;
    return { before, after: changed ? resolved : before, candidate: resolved, changed, keptNewer: false };
};

export const createFileDeviceCache = (filePath, options = {}) => {
    const defaultTtlMs = options.ttlMs ?? 5 * 60 * 1000;
    let data = {};
    let loaded = false;
    let writing = Promise.resolve();
    const load = async () => {
        if (loaded) return;
        try {
            const parsed = JSON.parse(await fs.readFile(filePath, 'utf8'));
            if (parsed && typeof parsed === 'object') data = parsed;
        }
        catch (error) {
            if (error?.code !== 'ENOENT') throw error;
        }
        loaded = true;
    };
    const persist = () => {
        writing = writing.then(async () => {
            await fs.mkdir(path.dirname(filePath), { recursive: true });
            const tmp = `${filePath}.${process.pid}.tmp`;
            await fs.writeFile(tmp, JSON.stringify(data), { mode: 0o600 });
            await fs.rename(tmp, filePath);
        }).catch(() => {});
        return writing;
    };
    const prune = () => {
        const now = Date.now();
        for (const [key, entry] of Object.entries(data)) {
            if (entry && entry.expiresAt && entry.expiresAt <= now) delete data[key];
        }
    };
    return {
        async get(key) {
            await load();
            prune();
            return data[key]?.value;
        },
        async set(key, value, ttlMs) {
            await load();
            const ttl = ttlMs ?? defaultTtlMs;
            data[key] = { value, expiresAt: ttl > 0 ? Date.now() + ttl : 0 };
            await persist();
        },
        async del(key) {
            await load();
            if (key in data) {
                delete data[key];
                await persist();
            }
        },
        async flushAll() {
            await load();
            data = {};
            await persist();
        },
        async close() {
            await writing;
        }
    };
};

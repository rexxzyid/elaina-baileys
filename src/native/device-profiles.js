/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { randomInt } from 'crypto';
import { Boom } from '@hapi/boom';
import {
    PLATFORM,
    IOS_DEVICE,
    IOS_DEVICE_PROFILES,
    ANDROID_DEVICE_PROFILES,
    DEFAULT_IOS_KEY,
    DEFAULT_ANDROID_KEY,
    DEFAULT_ANDROID_POOL
} from './device-profiles-data.js';

export {
    PLATFORM,
    WHATSAPP_PACKAGE,
    WHATSAPP_BUSINESS_PACKAGE,
    IOS_BUNDLE_ID,
    IOS_BUSINESS_BUNDLE_ID,
    IOS_STATIC_TOKEN,
    IOS_BUSINESS_STATIC_TOKEN,
    IOS_VERSION_FALLBACK,
    ANDROID_VERSION_FALLBACK,
    IOS_USER_AGENT,
    IOS_DEVICE,
    IOS_DEVICE_PROFILES,
    ANDROID_DEVICE_PROFILES,
    DEFAULT_IOS_KEY,
    DEFAULT_ANDROID_KEY,
    DEFAULT_ANDROID_POOL
} from './device-profiles-data.js';

const normalizeDeviceKey = (value) => String(value ?? '').toLowerCase().replace(/[\s_-]/g, '');
const IOS_MAP = new Map(Object.keys(IOS_DEVICE_PROFILES).map(k => [normalizeDeviceKey(k), IOS_DEVICE_PROFILES[k]]));
const ANDROID_MAP = new Map(Object.keys(ANDROID_DEVICE_PROFILES).map(k => [normalizeDeviceKey(k), ANDROID_DEVICE_PROFILES[k]]));

export const platformForOs = (os, business) => {
    const android = String(os).toLowerCase() === 'android';
    if (business) {
        return android ? PLATFORM.ANDROID_BUSINESS : PLATFORM.IOS_BUSINESS;
    }
    return android ? PLATFORM.ANDROID : PLATFORM.IOS;
};

export const isBusinessPlatform = (platform) => platform === PLATFORM.ANDROID_BUSINESS || platform === PLATFORM.IOS_BUSINESS;

const wantsBusiness = (env) => {
    const v = String(env?.WA_BUSINESS || '').toLowerCase().trim();
    return v === '1' || v === 'true' || v === 'yes' || v === 'on';
};

let autoAndroidKey = null;
const pickAutoAndroidKey = (env) => {
    if (autoAndroidKey) {
        return autoAndroidKey;
    }
    const rawPool = env?.WA_ANDROID_DEVICE_POOL
        ? String(env.WA_ANDROID_DEVICE_POOL).split(',').map(s => s.trim()).filter(Boolean)
        : DEFAULT_ANDROID_POOL;
    const pool = rawPool.length ? rawPool : [DEFAULT_ANDROID_KEY];
    autoAndroidKey = normalizeDeviceKey(pool[randomInt(pool.length)]);
    return autoAndroidKey;
};

export const resetAutoDevice = () => {
    autoAndroidKey = null;
};

const ANDROID_VERSION_TO_API = {
    '10': 29,
    '11': 30,
    '12': 31,
    '13': 33,
    '14': 34,
    '15': 35,
    '16': 36,
    '17': 37
};

export const firstApiLevelFor = (device) => {
    const pinned = device?.firstApiLevel;
    if (pinned != null && String(pinned).trim() !== '') {
        const n = parseInt(pinned, 10);
        if (Number.isFinite(n) && n > 0) {
            return String(n);
        }
    }
    const major = String(device?.osVersion ?? '').trim().split('.')[0];
    return String(ANDROID_VERSION_TO_API[major] ?? 34);
};

export const getDeviceProfile = (env = process.env) => {
    const osType = String(env?.WA_OS || 'ios').toLowerCase().trim();
    const business = wantsBusiness(env);
    if (osType === 'android') {
        const raw = String(env?.WA_DEVICE || '').trim();
        const profileKey = raw
            ? (normalizeDeviceKey(raw) === 'auto' ? pickAutoAndroidKey(env) : normalizeDeviceKey(raw))
            : normalizeDeviceKey(DEFAULT_ANDROID_KEY);
        const found = ANDROID_MAP.get(profileKey) || null;
        if (found) {
            const picked = {
                ...found,
                business,
                platform: business ? PLATFORM.ANDROID_BUSINESS : PLATFORM.ANDROID
            };
            if (env?.WA_DEVICE_RAM) {
                picked.ram = env.WA_DEVICE_RAM;
            }
            if (env?.WA_DEVICE_FIRST_API_LEVEL) {
                picked.firstApiLevel = env.WA_DEVICE_FIRST_API_LEVEL;
            }
            if (env?.WA_DEVICE_INCREMENTAL) {
                picked.osBuildIncremental = env.WA_DEVICE_INCREMENTAL;
            }
            return picked;
        }
        return {
            os: 'android',
            business,
            platform: business ? PLATFORM.ANDROID_BUSINESS : PLATFORM.ANDROID,
            model: env?.WA_DEVICE_MODEL || 'Samsung Galaxy A16 5G',
            manufacturer: env?.WA_DEVICE_MANUFACTURER || 'samsung',
            osVersion: env?.WA_DEVICE_OS_VERSION || '17',
            osBuildNumber: env?.WA_DEVICE_BUILD || 'CP2A.260605.016',
            osBuildIncremental: env?.WA_DEVICE_INCREMENTAL || undefined,
            modelId: env?.WA_DEVICE_MODEL_ID || 'SM-A166B',
            board: env?.WA_DEVICE_BOARD || undefined,
            codename: env?.WA_DEVICE_CODENAME || (env?.WA_DEVICE_MODEL_ID || env?.WA_DEVICE_MODEL ? undefined : 'a16x'),
            ram: env?.WA_DEVICE_RAM || '5.62',
            firstApiLevel: env?.WA_DEVICE_FIRST_API_LEVEL || (env?.WA_DEVICE_OS_VERSION ? undefined : 34),
            deviceModelType: 2
        };
    }
    const profileKey = normalizeDeviceKey(env?.WA_DEVICE || DEFAULT_IOS_KEY);
    const found = IOS_MAP.get(profileKey) || null;
    if (found) {
        return {
            ...found,
            business,
            platform: business ? PLATFORM.IOS_BUSINESS : PLATFORM.IOS
        };
    }
    return {
        os: 'ios',
        business,
        platform: business ? PLATFORM.IOS_BUSINESS : PLATFORM.IOS,
        model: env?.WA_DEVICE_MODEL || IOS_DEVICE.model,
        manufacturer: env?.WA_DEVICE_MANUFACTURER || IOS_DEVICE.manufacturer,
        osVersion: env?.WA_DEVICE_OS_VERSION || IOS_DEVICE.osVersion,
        osBuildNumber: env?.WA_DEVICE_BUILD || IOS_DEVICE.osBuildNumber,
        modelId: env?.WA_DEVICE_MODEL_ID || IOS_DEVICE.modelId,
        deviceModelType: 2
    };
};

const REQUIRED_FIELDS = {
    ios: ['model', 'modelId', 'osVersion', 'osBuildNumber'],
    android: ['model', 'manufacturer', 'modelId', 'osVersion', 'osBuildNumber', 'ram']
};

export const resolveDeviceProfile = (device, env = process.env) => {
    if (device === undefined || device === null) {
        return getDeviceProfile(env);
    }
    let profile;
    if (typeof device === 'string') {
        const key = normalizeDeviceKey(device.trim());
        profile = key === 'auto'
            ? ANDROID_MAP.get(pickAutoAndroidKey(env))
            : IOS_MAP.get(key) || ANDROID_MAP.get(key) || null;
        if (!profile) {
            throw new Boom(`unknown device "${device}"`, { statusCode: 400 });
        }
    }
    else if (typeof device === 'object' && !Array.isArray(device)) {
        if (device.os !== 'ios' && device.os !== 'android') {
            throw new Boom("device.os must be 'ios' or 'android'", { statusCode: 400 });
        }
        profile = device.os === 'ios'
            ? { ...device, manufacturer: device.manufacturer || 'Apple' }
            : { ...device };
        const missing = REQUIRED_FIELDS[device.os].filter(f => !String(profile[f] ?? '').trim());
        if (missing.length) {
            throw new Boom(`the device is missing: ${missing.join(', ')}`, { statusCode: 400 });
        }
    }
    else {
        throw new Boom('device must be a profile key or a profile object', { statusCode: 400 });
    }
    const business = typeof profile.business === 'boolean' ? profile.business : wantsBusiness(env);
    return {
        ...profile,
        business,
        platform: platformForOs(profile.os, business)
    };
};

const SAMSUNG_FIRMWARE = {
    '15': { api: 35, year: 'Y', months: 'DEFGHIJK' },
    '16': { api: 36, year: 'Z', months: 'ABCDEF' },
    '17': { api: 37, year: 'Z', months: 'IJKL' }
};

export const withFirmware = (device) => {
    if (!device || device.os !== 'android' || device.osBuildIncremental || !/^SM-[A-Z]\d{3}[A-Z]$/.test(String(device.modelId))) {
        return device;
    }
    const fw = SAMSUNG_FIRMWARE[String(device.osVersion).split('.')[0]];
    if (!fw) {
        return device;
    }
    const pick = (s) => s[randomInt(s.length)];
    const release = Math.max(0, fw.api - (parseInt(device.firstApiLevel, 10) || fw.api));
    return {
        ...device,
        osBuildIncremental: device.modelId.slice(3) + 'XXU' + pick('123456789') +
            String.fromCharCode(65 + release) + fw.year + pick(fw.months) + pick('123456789')
    };
};

export const yearClassFromRam = (ramGiB) => {
    const bytes = Number(ramGiB) * 1073741824;
    if (!Number.isFinite(bytes) || bytes <= 0) return 2015;
    if (bytes <= 805306368) return 2010;
    if (bytes <= 1073741824) return 2012;
    if (bytes <= 1610612736) return 2013;
    if (bytes <= 2147483648) return 2013;
    if (bytes <= 3221225472) return 2014;
    if (bytes <= 5368709120) return 2015;
    return 2016;
};

export const memClassFromRam = (ramGiB) => {
    const g = Number(ramGiB);
    if (!Number.isFinite(g) || g <= 0) return 256;
    if (g < 1) return 48;
    if (g < 2) return 96;
    if (g < 3) return 128;
    if (g < 4) return 192;
    return 256;
};

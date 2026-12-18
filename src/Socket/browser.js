/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { platform, release } from 'os';
import { proto } from '../../WAProto/index.js';
const PLATFORM_MAP = Object.assign(Object.create(null), {
    aix: 'AIX',
    darwin: 'Mac OS',
    win32: 'Windows',
    android: 'Android',
    freebsd: 'FreeBSD',
    openbsd: 'OpenBSD',
    sunos: 'Solaris',
    linux: undefined,
    haiku: undefined,
    cygwin: undefined,
    netbsd: undefined
});
const DEFAULT_BROWSER = 'Chrome';
const BROWSER_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,31}$/;
const BROWSER_VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9 ._()+:-]{0,63}$/;
const DEFAULT_VERSIONS = Object.assign(Object.create(null), {
    Ubuntu: '22.04.4',
    'Mac OS': '14.4.1',
    Baileys: '6.5.0',
    Windows: '10.0.22631',
    Android: '14.0.0'
});
const FALLBACK_TUPLE = ['Ubuntu', DEFAULT_BROWSER, DEFAULT_VERSIONS.Ubuntu];
const normalizeBrowser = browser => {
    const value = typeof browser === 'string' ? browser.trim() : '';
    return BROWSER_NAME_RE.test(value) ? value : undefined;
};
const normalizeVersion = (version, fallback) => {
    const value = typeof version === 'string' ? version.trim() : '';
    if (BROWSER_VERSION_RE.test(value)) {
        return value;
    }
    return fallback;
};
const makeBrowserTuple = (os, browser, version) => {
    const name = normalizeBrowser(browser);
    if (!name) {
        return undefined;
    }
    const explicitVersion = normalizeVersion(version, undefined);
    if (version !== undefined && version !== null && !explicitVersion) {
        return undefined;
    }
    const safeVersion = explicitVersion || DEFAULT_VERSIONS[os];
    if (!safeVersion) {
        return undefined;
    }
    return [os, name, safeVersion];
};
const appropriateBrowser = (browser = DEFAULT_BROWSER) => {
    const os = PLATFORM_MAP[platform()] || 'Ubuntu';
    return makeBrowserTuple(os, browser, release()) ||
        makeBrowserTuple(os, DEFAULT_BROWSER, DEFAULT_VERSIONS[os]) ||
        FALLBACK_TUPLE;
};
export const Browsers = {
    ubuntu: (browser, version) => makeBrowserTuple('Ubuntu', browser, version ?? DEFAULT_VERSIONS.Ubuntu) || appropriateBrowser(),
    macOS: (browser, version) => makeBrowserTuple('Mac OS', browser, version ?? DEFAULT_VERSIONS['Mac OS']) || appropriateBrowser(),
    baileys: (browser, version) => makeBrowserTuple('Baileys', browser, version ?? DEFAULT_VERSIONS.Baileys) || appropriateBrowser(),
    windows: (browser, version) => makeBrowserTuple('Windows', browser, version ?? DEFAULT_VERSIONS.Windows) || appropriateBrowser(),
    android: (browser, version) => makeBrowserTuple('Android', browser, version ?? DEFAULT_VERSIONS.Android) || appropriateBrowser(),

    appropriate: browser => appropriateBrowser(browser)
};
/**
 * Coerces a browser tuple from user configuration into the shape WhatsApp expects.
 * Invalid input falls back to the host-appropriate Chrome tuple instead of throwing
 * while a socket is starting.
 */
export const sanitizeBrowser = browser => {
    if (Array.isArray(browser) && browser.length >= 3) {
        const os = typeof browser[0] === 'string' && browser[0].trim() ? browser[0].trim() : undefined;
        const tuple = makeBrowserTuple(os, browser[1], browser[2]);
        if (tuple) {
            return tuple;
        }
    }
    return appropriateBrowser(DEFAULT_BROWSER);
};
export const getPlatformId = (browser) => {
    const platformType = proto.DeviceProps.PlatformType[String(browser).toUpperCase()];
    return platformType ? platformType.toString() : '1';
};

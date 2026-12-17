/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { proto } from '../../WAProto/index.js';
export var CompanionWebClientType;
(function (CompanionWebClientType) {
    CompanionWebClientType[CompanionWebClientType["UNKNOWN"] = 0] = "UNKNOWN";
    CompanionWebClientType[CompanionWebClientType["CHROME"] = 1] = "CHROME";
    CompanionWebClientType[CompanionWebClientType["EDGE"] = 2] = "EDGE";
    CompanionWebClientType[CompanionWebClientType["FIREFOX"] = 3] = "FIREFOX";
    CompanionWebClientType[CompanionWebClientType["IE"] = 4] = "IE";
    CompanionWebClientType[CompanionWebClientType["OPERA"] = 5] = "OPERA";
    CompanionWebClientType[CompanionWebClientType["SAFARI"] = 6] = "SAFARI";
    CompanionWebClientType[CompanionWebClientType["ELECTRON"] = 7] = "ELECTRON";
    CompanionWebClientType[CompanionWebClientType["UWP"] = 8] = "UWP";
    CompanionWebClientType[CompanionWebClientType["OTHER_WEB_CLIENT"] = 9] = "OTHER_WEB_CLIENT";
})(CompanionWebClientType || (CompanionWebClientType = {}));

const BROWSER_NAME_MAP = Object.assign(Object.create(null), {
    chrome: CompanionWebClientType.CHROME,
    edge: CompanionWebClientType.EDGE,
    firefox: CompanionWebClientType.FIREFOX,
    ie: CompanionWebClientType.IE,
    opera: CompanionWebClientType.OPERA,
    safari: CompanionWebClientType.SAFARI,
    electron: CompanionWebClientType.ELECTRON,
    desktop: CompanionWebClientType.ELECTRON
});

export const getCompanionWebClientType = ([os, browserName]) => {
    const osLower = typeof os === 'string' ? os.toLowerCase() : '';
    if (osLower === 'windows') {
        return CompanionWebClientType.UWP;
    }
    const name = typeof browserName === 'string' ? browserName.toLowerCase() : '';
    return BROWSER_NAME_MAP[name] || CompanionWebClientType.OTHER_WEB_CLIENT;
};

export const getCompanionPlatformId = (browser, spoofAndroid = false) => {
    return spoofAndroid ? 'e' : getCompanionWebClientType(browser).toString();
};
const PAIRING_CODE_OS = ['Mac OS', 'Windows', 'Ubuntu', 'Android'];
export const getPairingCodePlatform = (browser, spoofAndroid = false) => {
    if (spoofAndroid) {
        return { id: getCompanionPlatformId(browser, true), display: 'Android (13)' };
    }
    const [os, browserName] = browser;
    if (String(browserName).toLowerCase().includes('android')) {
        return { id: getCompanionPlatformId(browser), display: `${browserName} (${os})` };
    }
    const name = browserName === 'Desktop' || Object.prototype.hasOwnProperty.call(BROWSER_NAME_MAP, String(browserName).toLowerCase())
        ? browserName
        : 'Chrome';
    const knownOs = PAIRING_CODE_OS.includes(os) ? os : 'Mac OS';
    return { id: getCompanionPlatformId([knownOs, name, browser[2]]), display: `${name} (${knownOs})` };
};

export const buildPairingQRData = (ref, noiseKeyB64, identityKeyB64, advB64, browser, spoofAndroid = false) => {
    return 'https://wa.me/settings/linked_devices#' + [
        ref,
        noiseKeyB64,
        identityKeyB64,
        advB64,
        getCompanionPlatformId(browser, spoofAndroid)
    ].join(',');
};

export const getPlatformType = (platform) => {
    const platformUpper = (platform ?? '').toUpperCase();
    if (platformUpper === 'WINDOWS' || platformUpper === 'DESKTOP') {
        return proto.DeviceProps.PlatformType.DESKTOP;
    }
    if (platformUpper === 'ANDROID') {
        return proto.DeviceProps.PlatformType.ANDROID_PHONE;
    }
    return proto.DeviceProps.PlatformType[platformUpper] || proto.DeviceProps.PlatformType.CHROME;
};
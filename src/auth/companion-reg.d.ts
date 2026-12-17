/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function getCompanionWebClientType(browser: [any, any]): number;
export function getCompanionPlatformId(browser: any, spoofAndroid?: boolean): string;
export function getPairingCodePlatform(browser: any, spoofAndroid?: boolean): { id: string; display: string };
export function buildPairingQRData(ref: any, noiseKeyB64: any, identityKeyB64: any, advB64: any, browser: any, spoofAndroid?: boolean): string;
export function getPlatformType(platform: string): number;
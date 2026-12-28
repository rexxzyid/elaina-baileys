/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const ANDROID_SALT: Buffer;
export const ABOUT_LOGO_PATHS: string[];
export const PERSONAL_PACKAGE: string;
export const BUSINESS_PACKAGE: string;
export interface ApkMaterial {
    packageName: string;
    secretKey: Buffer;
    classesDexMd5: Buffer;
    classesDexSha256?: Buffer | null;
    apkSize?: number | null;
    apkSha256Full?: Buffer | null;
    apkSha256First10M?: Buffer | null;
    gpHash?: string | null;
    nativeLibSha256?: Buffer | null;
    certificates: Buffer[];
    aboutLogoFrom?: string | null;
    apkVersion?: string | null;
    apkVersionCode?: number | string | null;
}
export function readZipDirectory(buf: Buffer): Map<string, { method: number; compressedSize: number; size: number; localHeaderOffset: number }>;
export function readZipEntry(buf: Buffer, entries: Map<string, any>, name: string): Buffer | null;
export function certificatesFromPkcs7(der: Buffer): Buffer[];
export function parseManifest(buf: Buffer): { packageName: string | null; versionName: string | null; versionCode: number | string | null; permissions: string[] };
export function extractMaterial(base: Buffer, splits?: Array<{ name: string; data: Buffer }>): ApkMaterial;
export function permissionsHash(permissions: string[]): string | null;
export function deriveSecretKey(packageName: string, aboutLogo: Buffer): Buffer;
export function computeToken(material: Pick<ApkMaterial, 'secretKey' | 'certificates' | 'classesDexMd5'>, national: string | number): string;
export function describeCertificate(der: Buffer): { subject: string; issuer: string; fingerprint256: string; validFrom: string; validTo: string } | null;
export function looksLikeWhatsAppCertificate(description: { subject?: string } | null): boolean;
export function materialToJson(material: ApkMaterial): Record<string, any>;
export function materialFromJson(json: Record<string, any>): ApkMaterial;

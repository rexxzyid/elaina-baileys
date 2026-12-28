/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { createHash, createHmac, pbkdf2Sync, X509Certificate } from 'crypto';
import { inflateRawSync } from 'zlib';
import { Boom } from '@hapi/boom';
import { WHATSAPP_PACKAGE } from './device-profiles-data.js';

/* Android registration token material adapted from whalibmob (MIT, Kunboruto20). */
export const ANDROID_SALT = Buffer.from(
    'PkTwKSZqUfAUyR0rPQ8hYJ0wNsQQ3dW1+3SCnyTXIfEAxxS75FwkDf47wNv/c8pP' +
    '3p0GXKR6OOQmhyERwx74fw1RYSU10I4r1gyBVDbRJ40pidjM41G1I1oN',
    'base64'
);
export const ABOUT_LOGO_PATHS = [
    'res/drawable-hdpi/about_logo.png',
    'res/drawable-hdpi-v4/about_logo.png',
    'res/drawable-xxhdpi-v4/about_logo.png'
];
export const PERSONAL_PACKAGE = WHATSAPP_PACKAGE;
export const BUSINESS_PACKAGE = 'com.whatsapp.w4b';
const PBKDF2_ITERATIONS = 128;
const PBKDF2_KEY_SIZE = 64;

const findEndOfCentralDirectory = (buf) => {
    const min = Math.max(0, buf.length - (0xffff + 22));
    for (let i = buf.length - 22; i >= min; i--) {
        if (buf.readUInt32LE(i) === 0x06054b50) {
            return i;
        }
    }
    return -1;
};

export const readZipDirectory = (buf) => {
    const eocd = findEndOfCentralDirectory(buf);
    if (eocd < 0) {
        throw new Boom('not a zip archive: no end-of-central-directory record', { statusCode: 400 });
    }
    let count = buf.readUInt16LE(eocd + 10);
    let offset = buf.readUInt32LE(eocd + 16);
    if (count === 0xffff || offset === 0xffffffff) {
        const locator = eocd - 20;
        if (locator < 0 || buf.readUInt32LE(locator) !== 0x07064b50) {
            throw new Boom('zip needs ZIP64 but carries no ZIP64 locator', { statusCode: 400 });
        }
        const zip64 = Number(buf.readBigUInt64LE(locator + 8));
        if (buf.readUInt32LE(zip64) !== 0x06064b50) {
            throw new Boom('bad ZIP64 end-of-central-directory record', { statusCode: 400 });
        }
        count = Number(buf.readBigUInt64LE(zip64 + 32));
        offset = Number(buf.readBigUInt64LE(zip64 + 48));
    }
    const entries = new Map();
    let p = offset;
    for (let i = 0; i < count; i++) {
        if (buf.readUInt32LE(p) !== 0x02014b50) {
            break;
        }
        const method = buf.readUInt16LE(p + 10);
        const compressedSize = buf.readUInt32LE(p + 20);
        const size = buf.readUInt32LE(p + 24);
        const nameLen = buf.readUInt16LE(p + 28);
        const extraLen = buf.readUInt16LE(p + 30);
        const commentLen = buf.readUInt16LE(p + 32);
        const localHeaderOffset = buf.readUInt32LE(p + 42);
        const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
        entries.set(name, { method, compressedSize, size, localHeaderOffset });
        p += 46 + nameLen + extraLen + commentLen;
    }
    return entries;
};

export const readZipEntry = (buf, entries, name) => {
    const entry = entries.get(name);
    if (!entry) {
        return null;
    }
    const lh = entry.localHeaderOffset;
    if (buf.readUInt32LE(lh) !== 0x04034b50) {
        throw new Boom(`bad local header for ${name}`, { statusCode: 400 });
    }
    const nameLen = buf.readUInt16LE(lh + 26);
    const extraLen = buf.readUInt16LE(lh + 28);
    const start = lh + 30 + nameLen + extraLen;
    const raw = buf.slice(start, start + entry.compressedSize);
    if (entry.method === 0) {
        return raw;
    }
    if (entry.method === 8) {
        return inflateRawSync(raw);
    }
    throw new Boom(`unsupported zip compression method ${entry.method} for ${name}`, { statusCode: 400 });
};

const readTlv = (buf, pos) => {
    const tag = buf[pos];
    let p = pos + 1;
    let len = buf[p++];
    if (len & 0x80) {
        const n = len & 0x7f;
        if (n === 0) {
            throw new Boom('indefinite DER length', { statusCode: 400 });
        }
        len = 0;
        for (let i = 0; i < n; i++) {
            len = (len << 8) | buf[p++];
        }
    }
    return { tag, headerLength: p - pos, length: len, contentStart: p, end: p + len };
};

export const certificatesFromPkcs7 = (der) => {
    const contentInfo = readTlv(der, 0);
    let p = contentInfo.contentStart;
    const oid = readTlv(der, p);
    p = oid.end;
    const explicit = readTlv(der, p);
    const signedData = readTlv(der, explicit.contentStart);
    let q = signedData.contentStart;
    while (q < signedData.end) {
        const field = readTlv(der, q);
        if (field.tag === 0xa0) {
            const out = [];
            let c = field.contentStart;
            while (c < field.end) {
                const cert = readTlv(der, c);
                if (cert.tag === 0x30) {
                    out.push(der.slice(c, cert.end));
                }
                c = cert.end;
            }
            return out;
        }
        q = field.end;
    }
    return [];
};

const RES_STRING_POOL_TYPE = 0x0001;
const RES_XML_START_ELEMENT = 0x0102;
const UTF8_FLAG = 0x0100;
const TYPE_STRING = 0x03;

const readStringPool = (buf, pos) => {
    const size = buf.readUInt32LE(pos + 4);
    const stringCount = buf.readUInt32LE(pos + 8);
    const flags = buf.readUInt32LE(pos + 16);
    const stringsStart = buf.readUInt32LE(pos + 20);
    const utf8 = (flags & UTF8_FLAG) !== 0;
    const strings = [];
    for (let i = 0; i < stringCount; i++) {
        const offset = buf.readUInt32LE(pos + 28 + i * 4);
        let p = pos + stringsStart + offset;
        if (p >= pos + size) {
            strings.push('');
            continue;
        }
        if (utf8) {
            let charLen = buf[p++];
            if (charLen & 0x80) {
                charLen = ((charLen & 0x7f) << 8) | buf[p++];
            }
            let byteLen = buf[p++];
            if (byteLen & 0x80) {
                byteLen = ((byteLen & 0x7f) << 8) | buf[p++];
            }
            strings.push(buf.toString('utf8', p, p + byteLen));
        }
        else {
            let len = buf.readUInt16LE(p);
            p += 2;
            if (len & 0x8000) {
                len = ((len & 0x7fff) << 16) | buf.readUInt16LE(p);
                p += 2;
            }
            strings.push(buf.toString('utf16le', p, p + len * 2));
        }
    }
    return strings;
};

export const parseManifest = (buf) => {
    const out = { packageName: null, versionName: null, versionCode: null, permissions: [] };
    if (!buf || buf.length < 8) {
        return out;
    }
    let strings = null;
    let pos = 8;
    while (pos + 8 <= buf.length) {
        const type = buf.readUInt16LE(pos);
        const chunkSize = buf.readUInt32LE(pos + 4);
        if (chunkSize <= 0 || pos + chunkSize > buf.length) {
            break;
        }
        if (type === RES_STRING_POOL_TYPE) {
            strings = readStringPool(buf, pos);
        }
        else if (type === RES_XML_START_ELEMENT && strings) {
            const ext = pos + 16;
            const nameIndex = buf.readUInt32LE(ext + 4);
            const attributeStart = buf.readUInt16LE(ext + 8);
            const attributeSize = buf.readUInt16LE(ext + 10);
            const attributeCount = buf.readUInt16LE(ext + 12);
            const elementName = strings[nameIndex];
            const attr = (wantName) => {
                for (let i = 0; i < attributeCount; i++) {
                    const a = ext + attributeStart + i * attributeSize;
                    if (strings[buf.readUInt32LE(a + 4)] !== wantName) {
                        continue;
                    }
                    const rawValue = buf.readUInt32LE(a + 8);
                    const dataType = buf[a + 15];
                    const data = buf.readUInt32LE(a + 16);
                    if (rawValue !== 0xffffffff && strings[rawValue] !== undefined) {
                        return strings[rawValue];
                    }
                    return dataType === TYPE_STRING ? strings[data] : String(data);
                }
                return null;
            };
            if (elementName === 'manifest') {
                out.packageName = attr('package');
                out.versionName = attr('versionName');
                const vc = attr('versionCode');
                out.versionCode = vc == null ? null : (/^\d+$/.test(vc) ? parseInt(vc, 10) : vc);
            }
            else if (elementName === 'uses-permission' || elementName === 'uses-permission-sdk-23') {
                const name = attr('name');
                if (name) {
                    out.permissions.push(name);
                }
            }
        }
        pos += chunkSize;
    }
    return out;
};

const isDensitySplit = (fileName) => /dpi$/i.test(String(fileName).replace(/\.apk$/i, ''));

export const extractMaterial = (base, splits = []) => {
    const entries = readZipDirectory(base);
    let aboutLogo = null;
    let aboutLogoFrom = null;
    for (const candidate of ABOUT_LOGO_PATHS) {
        aboutLogo = readZipEntry(base, entries, candidate);
        if (aboutLogo) {
            aboutLogoFrom = candidate;
            break;
        }
        for (const split of splits) {
            if (!isDensitySplit(split.name)) {
                continue;
            }
            aboutLogo = readZipEntry(split.data, readZipDirectory(split.data), candidate);
            if (aboutLogo) {
                aboutLogoFrom = `${split.name}:${candidate}`;
                break;
            }
        }
        if (aboutLogo) {
            break;
        }
    }
    if (!aboutLogo) {
        throw new Boom('about_logo.png is in neither the base APK nor any density split', { statusCode: 400 });
    }
    const classesDex = readZipEntry(base, entries, 'classes.dex');
    if (!classesDex) {
        throw new Boom('classes.dex missing from the base APK', { statusCode: 400 });
    }
    const certificates = [];
    for (const name of entries.keys()) {
        if (!/^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(name)) {
            continue;
        }
        for (const cert of certificatesFromPkcs7(readZipEntry(base, entries, name))) {
            certificates.push(cert);
        }
    }
    if (!certificates.length) {
        throw new Boom('no v1 signing certificate in META-INF', { statusCode: 400 });
    }
    const manifest = parseManifest(readZipEntry(base, entries, 'AndroidManifest.xml'));
    const packageName = manifest.packageName || PERSONAL_PACKAGE;
    let nativeLibSha256 = null;
    for (const abi of ['arm64-v8a', 'armeabi-v7a', 'x86_64', 'x86']) {
        const p = `lib/${abi}/libwhatsapp.so`;
        let so = readZipEntry(base, entries, p);
        if (!so) {
            for (const split of splits) {
                so = readZipEntry(split.data, readZipDirectory(split.data), p);
                if (so) {
                    break;
                }
            }
        }
        if (so) {
            nativeLibSha256 = createHash('sha256').update(so).digest();
            break;
        }
    }
    return {
        packageName,
        secretKey: deriveSecretKey(packageName, aboutLogo),
        classesDexMd5: createHash('md5').update(classesDex).digest(),
        classesDexSha256: createHash('sha256').update(classesDex).digest(),
        apkSize: base.length,
        apkSha256Full: createHash('sha256').update(base).digest(),
        apkSha256First10M: createHash('sha256').update(base.subarray(0, 0xA00000)).digest(),
        gpHash: permissionsHash(manifest.permissions),
        nativeLibSha256,
        certificates,
        aboutLogoFrom,
        apkVersion: manifest.versionName,
        apkVersionCode: manifest.versionCode
    };
};

export const permissionsHash = (permissions) => {
    if (!Array.isArray(permissions) || !permissions.length) {
        return null;
    }
    let names = permissions.slice();
    if (names.includes('android.permission.BLUETOOTH_CONNECT')) {
        names = names.filter(n => n !== 'android.permission.BLUETOOTH');
    }
    names.sort();
    return createHash('sha256').update(Buffer.from(names.join(''), 'utf8')).digest('base64');
};

export const deriveSecretKey = (packageName, aboutLogo) => pbkdf2Sync(
    Buffer.concat([Buffer.from(packageName, 'utf8'), aboutLogo]),
    ANDROID_SALT,
    PBKDF2_ITERATIONS,
    PBKDF2_KEY_SIZE,
    'sha1'
);

export const computeToken = (material, national) => {
    const mac = createHmac('sha1', material.secretKey);
    for (const cert of material.certificates) {
        mac.update(cert);
    }
    mac.update(material.classesDexMd5);
    mac.update(Buffer.from(String(national), 'utf8'));
    return encodeURIComponent(mac.digest().toString('base64'));
};

export const describeCertificate = (der) => {
    if (typeof X509Certificate !== 'function') {
        return null;
    }
    try {
        const cert = new X509Certificate(der);
        return {
            subject: cert.subject.replace(/\n/g, ', '),
            issuer: cert.issuer.replace(/\n/g, ', '),
            fingerprint256: cert.fingerprint256,
            validFrom: cert.validFrom,
            validTo: cert.validTo
        };
    }
    catch {
        return null;
    }
};

export const looksLikeWhatsAppCertificate = (description) => Boolean(description && /WhatsApp/i.test(description.subject));

export const materialToJson = (material) => ({
    packageName: material.packageName,
    secretKey: material.secretKey.toString('base64'),
    classesDexMd5: material.classesDexMd5.toString('base64'),
    classesDexSha256: material.classesDexSha256 ? material.classesDexSha256.toString('base64') : null,
    apkSize: material.apkSize ?? null,
    apkSha256Full: material.apkSha256Full ? material.apkSha256Full.toString('base64') : null,
    apkSha256First10M: material.apkSha256First10M ? material.apkSha256First10M.toString('base64') : null,
    gpHash: material.gpHash || null,
    nativeLibSha256: material.nativeLibSha256 ? material.nativeLibSha256.toString('base64') : null,
    certificates: material.certificates.map(c => c.toString('base64')),
    apkVersion: material.apkVersion || null,
    apkVersionCode: material.apkVersionCode || null
});

export const materialFromJson = (json) => {
    if (!json || !json.secretKey || !json.classesDexMd5 || !Array.isArray(json.certificates)) {
        throw new Boom('android APK material file is incomplete', { statusCode: 400 });
    }
    return {
        packageName: json.packageName || PERSONAL_PACKAGE,
        secretKey: Buffer.from(json.secretKey, 'base64'),
        classesDexMd5: Buffer.from(json.classesDexMd5, 'base64'),
        classesDexSha256: json.classesDexSha256 ? Buffer.from(json.classesDexSha256, 'base64') : null,
        apkSize: json.apkSize ?? null,
        apkSha256Full: json.apkSha256Full ? Buffer.from(json.apkSha256Full, 'base64') : null,
        apkSha256First10M: json.apkSha256First10M ? Buffer.from(json.apkSha256First10M, 'base64') : null,
        gpHash: json.gpHash || null,
        nativeLibSha256: json.nativeLibSha256 ? Buffer.from(json.nativeLibSha256, 'base64') : null,
        certificates: json.certificates.map(c => Buffer.from(c, 'base64')),
        apkVersion: json.apkVersion || null,
        apkVersionCode: json.apkVersionCode || null
    };
};

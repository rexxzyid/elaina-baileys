/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { spawn } from 'child_process';
import * as Crypto from 'crypto';
import { once } from 'events';
import { createReadStream, createWriteStream, promises as fs } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { pipeline, Readable, Transform } from 'stream';
import { URL } from 'url';
import { proto } from '../../WAProto/index.js';
import { DEFAULT_ORIGIN, MEDIA_HKDF_KEY_MAPPING, MEDIA_PATH_MAP, NEWSLETTER_MEDIA_PATH_MAP, UPLOAD_TIMEOUT } from '../Defaults/index.js';
import { getBinaryNodeChild, getBinaryNodeChildBuffer, jidNormalizedUser } from '../WABinary/index.js';
import { aesDecryptGCM, aesEncryptGCM, hkdf } from '../crypto/index.js';
import { generateMessageIDV2 } from '../internal/generics.js';
import { bufferSource, fileSource, newMp4BoxBudget, readAudioDuration, readMp4BoxData, readMp4Boxes, readMp4TimedHeader } from './audio-duration.js';
const getTmpFilesDirectory = () => tmpdir();
let imageProcessingLibrary;
export const getImageProcessingLibrary = async () => {
    if (imageProcessingLibrary) {
        return imageProcessingLibrary;
    }

    const [sharp, image, jimp] = await Promise.all([
        import('sharp').catch(() => { }),
        import('@napi-rs/image').catch(() => { }),
        import('jimp').catch(() => { })
    ]);
    if (sharp) {
        imageProcessingLibrary = { sharp };
    }
    else if (image) {
        imageProcessingLibrary = { image };
    }
    else if (jimp) {
        imageProcessingLibrary = { jimp };
    }
    else {
        throw new Boom('No image processing library available');
    }
    return imageProcessingLibrary;
};
export const hkdfInfoKey = (type) => {
    const hkdfInfo = MEDIA_HKDF_KEY_MAPPING[type];
    return `WhatsApp ${hkdfInfo} Keys`;
};
export const getRawMediaUploadData = async (media, mediaType, logger) => {
    const { stream } = await getStream(media);
    logger?.debug('got stream for raw upload');
    const hasher = Crypto.createHash('sha256');
    const filePath = join(tmpdir(), mediaType + generateMessageIDV2());
    const fileWriteStream = createWriteStream(filePath);
    let fileLength = 0;
    try {
        for await (const data of stream) {
            fileLength += data.length;
            hasher.update(data);
            if (!fileWriteStream.write(data)) {
                await once(fileWriteStream, 'drain');
            }
        }
        fileWriteStream.end();
        await once(fileWriteStream, 'finish');
        stream.destroy();
        const fileSha256 = hasher.digest();
        logger?.debug('hashed data for raw upload');
        return {
            filePath: filePath,
            fileSha256,
            fileLength
        };
    }
    catch (error) {
        fileWriteStream.destroy();
        stream.destroy();
        try {
            await fs.unlink(filePath);
        }
        catch {

        }
        throw error;
    }
};

export async function getMediaKeys(buffer, mediaType, info) {
    if (!buffer) {
        throw new Boom('Cannot derive from empty media key');
    }
    if (typeof buffer === 'string') {
        buffer = Buffer.from(buffer.replace('data:;base64,', ''), 'base64');
    }

    const expandedMediaKey = hkdf(buffer, 112, { info: info ?? hkdfInfoKey(mediaType) });
    return {
        iv: expandedMediaKey.slice(0, 16),
        cipherKey: expandedMediaKey.slice(16, 48),
        macKey: expandedMediaKey.slice(48, 80)
    };
}

const videoThumbArgs = (path, time, filter) => [
    '-loglevel', 'error',
    '-ss', String(time),
    '-i', path,
    '-an', '-sn', '-dn',
    '-map_metadata', '-1',
    '-vf', filter,
    '-frames:v', '1',
    '-c:v', 'mjpeg',
    '-f', 'image2pipe',
    'pipe:1'
];
const runFfmpegImagePipe = async (args) => {
    const ffmpeg = spawn('ffmpeg', args, {
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let buffer = Buffer.alloc(0);
    const stderrChunks = [];
    ffmpeg.stdout.on('data', (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
    });
    ffmpeg.stderr.on('data', (chunk) => stderrChunks.push(chunk));
    const code = await new Promise((resolve, reject) => {
        ffmpeg.once('error', reject);
        ffmpeg.once('close', resolve);
    });
    if (code !== 0) {
        throw new Boom(`FFmpeg failed (code ${code}):\n` +
            Buffer.concat(stderrChunks).toString('utf8'));
    }
    return buffer;
};
const probeVideo = async (path) => {
    const ffprobe = spawn('ffprobe', [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=width,height,duration:format=duration',
        '-of', 'json',
        path
    ], {
        stdio: ['ignore', 'pipe', 'pipe']
    });
    let stdout = '';
    const stderrChunks = [];
    ffprobe.stdout.on('data', (chunk) => {
        stdout += chunk.toString();
    });
    ffprobe.stderr.on('data', (chunk) => stderrChunks.push(chunk));
    const code = await new Promise((resolve, reject) => {
        ffprobe.once('error', reject);
        ffprobe.once('close', resolve);
    });
    if (code !== 0) {
        throw new Boom(`FFprobe failed (code ${code}):\n` +
            Buffer.concat(stderrChunks).toString('utf8'));
    }
    const info = JSON.parse(stdout);
    const stream = info.streams?.[0] || {};
    const width = Number(stream.width);
    const height = Number(stream.height);
    const duration = Number(stream.duration ?? info.format?.duration);
    return {
        width: Number.isFinite(width) && width > 0 ? width : undefined,
        height: Number.isFinite(height) && height > 0 ? height : undefined,
        duration: Number.isFinite(duration) && duration > 0 ? duration : undefined
    };
};
export const extractVideoThumb = async (path, time, size) =>
    runFfmpegImagePipe(videoThumbArgs(path, time, `scale=${size.width}:-1`));
export const extractImageThumb = async (bufferOrFilePath, width = 32) => {

    if (bufferOrFilePath instanceof Readable) {
        bufferOrFilePath = await toBuffer(bufferOrFilePath);
    }
    const lib = await getImageProcessingLibrary();
    if ('sharp' in lib && lib.sharp?.default) {
        const img = lib.sharp.default(bufferOrFilePath);
        const dimensions = await img.metadata();
        const buffer = await img.rotate().resize(width).jpeg({ quality: 50 }).toBuffer();
        const swapped = dimensions.orientation >= 5;
        return {
            buffer,
            original: {
                width: swapped ? dimensions.height : dimensions.width,
                height: swapped ? dimensions.width : dimensions.height
            }
        };
    }
    else if ('image' in lib && lib.image?.Transformer) {
        if (!Buffer.isBuffer(bufferOrFilePath)) {
            bufferOrFilePath = await fs.readFile(bufferOrFilePath);
        }
        const img = new lib.image.Transformer(bufferOrFilePath);
        const dimensions = await img.metadata();
        const buffer = await img.resize(width, undefined, 0).jpeg(50);
        return {
            buffer,
            original: {
                width: dimensions.width,
                height: dimensions.height
            }
        };
    }
    else if ('jimp' in lib && lib.jimp?.Jimp) {
        const jimp = await lib.jimp.Jimp.read(bufferOrFilePath);
        const dimensions = {
            width: jimp.width,
            height: jimp.height
        };
        const buffer = await jimp
            .resize({ w: width, mode: lib.jimp.ResizeStrategy.BILINEAR })
            .getBuffer('image/jpeg', { quality: 50 });
        return {
            buffer,
            original: dimensions
        };
    }
    else {
        throw new Boom('No image processing library available');
    }
};
export const encodeBase64EncodedStringForUpload = (b64) => encodeURIComponent(b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/\=+$/, ''));
export const generateProfilePicture = async (mediaUpload, dimensions) => {
    let buffer;
    const { width: w = 720, height: h = 720 } = dimensions || {};
    if (Buffer.isBuffer(mediaUpload)) {
        buffer = mediaUpload;
    }
    else {

        const { stream } = await getStream(mediaUpload);

        buffer = await toBuffer(stream);
    }
    const lib = await getImageProcessingLibrary();
    let img;
    if ('sharp' in lib && lib.sharp?.default) {
        img = lib.sharp
            .default(buffer)
            .resize(w, h)
            .jpeg({
            quality: 80
        })
            .toBuffer();
    }
    else if ('image' in lib && lib.image?.Transformer) {
        img = new lib.image
            .Transformer(buffer)
            .resize(w, h, 0)
            .jpeg(80);
    }
    else if ('jimp' in lib && lib.jimp?.Jimp) {
        const jimp = await lib.jimp.Jimp.read(buffer);
        const min = Math.min(jimp.width, jimp.height);
        const cropped = jimp.crop({ x: 0, y: 0, w: min, h: min });
        img = cropped.resize({ w, h, mode: lib.jimp.ResizeStrategy.BILINEAR }).getBuffer('image/jpeg', { quality: 80 });
    }
    else {
        throw new Boom('No image processing library available');
    }
    return {
        img: await img
    };
};

export const mediaMessageSHA256B64 = (message) => {
    const media = Object.values(message)[0];
    return media?.fileSha256 && Buffer.from(media.fileSha256).toString('base64');
};
const MAX_AUDIO_STREAM_BYTES = 64 * 1024 * 1024;
const readAudioDurationSafely = async (source) => {
    try {
        return await readAudioDuration(source);
    }
    catch (error) {
        if (error instanceof RangeError) {
            return undefined;
        }
        throw error;
    }
};
export async function getAudioDuration(buffer) {
    if (Buffer.isBuffer(buffer)) {
        return readAudioDurationSafely(bufferSource(buffer));
    }
    if (typeof buffer === 'string') {
        const file = await fs.open(buffer, 'r');
        try {
            return await readAudioDurationSafely(await fileSource(file));
        }
        finally {
            await file.close();
        }
    }
    const chunks = [];
    let length = 0;
    for await (const chunk of buffer) {
        const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        length += data.length;
        if (length > MAX_AUDIO_STREAM_BYTES) {
            return undefined;
        }
        chunks.push(data);
    }
    return readAudioDurationSafely(bufferSource(Buffer.concat(chunks)));
}
export async function getVideoMetadata(filePath) {
    const file = await fs.open(filePath, 'r');
    try {
        const source = await fileSource(file);
        const budget = newMp4BoxBudget();
        const moov = (await readMp4Boxes(source, 0, source.size, budget)).find(box => box.type === 'moov');
        if (!moov) {
            return undefined;
        }
        const moovChildren = await readMp4Boxes(source, moov.start, moov.end, budget);
        const metadata = {};
        const mvhd = await readMp4TimedHeader(source, moovChildren.find(box => box.type === 'mvhd'));
        if (mvhd) {
            const seconds = Math.ceil(mvhd.duration / mvhd.timescale);
            if (seconds <= 0xffffffff) {
                metadata.seconds = seconds;
            }
        }
        for (const trak of moovChildren.filter(box => box.type === 'trak')) {
            const trakChildren = await readMp4Boxes(source, trak.start, trak.end, budget);
            const mdia = trakChildren.find(box => box.type === 'mdia');
            const hdlr = mdia && (await readMp4Boxes(source, mdia.start, mdia.end, budget)).find(box => box.type === 'hdlr');
            const tkhd = trakChildren.find(box => box.type === 'tkhd');
            if (!hdlr || !tkhd) {
                continue;
            }
            const handlerType = (await readMp4BoxData(source, hdlr, 12)).toString('latin1', 8, 12);
            if (handlerType !== 'vide') {
                continue;
            }
            const data = await readMp4BoxData(source, tkhd, 96);
            const isV1 = data[0] === 1;
            const matrixOffset = isV1 ? 52 : 40;
            if ((data[0] !== 0 && !isV1) || data.length < matrixOffset + 44) {
                continue;
            }
            const width = Math.round(data.readUInt32BE(matrixOffset + 36) / 0x10000);
            const height = Math.round(data.readUInt32BE(matrixOffset + 40) / 0x10000);
            if (!width || !height) {
                continue;
            }
            const isRotated = data.readInt32BE(matrixOffset) === 0 && data.readInt32BE(matrixOffset + 16) === 0;
            metadata.width = isRotated ? height : width;
            metadata.height = isRotated ? width : height;
            break;
        }
        return metadata.seconds || metadata.width ? metadata : undefined;
    }
    finally {
        await file.close();
    }
}

export async function getAudioWaveform(buffer, logger) {
    try {

        const { default: decoder } = await import('audio-decode');
        let audioData;
        if (Buffer.isBuffer(buffer)) {
            audioData = buffer;
        }
        else if (typeof buffer === 'string') {
            const rStream = createReadStream(buffer);
            audioData = await toBuffer(rStream);
        }
        else {
            audioData = await toBuffer(buffer);
        }
        const audioBuffer = await decoder(audioData);
        const rawData = audioBuffer.getChannelData(0);
        const samples = 64;
        const blockSize = Math.floor(rawData.length / samples);
        const filteredData = [];
        for (let i = 0; i < samples; i++) {
            const blockStart = blockSize * i;
            let sum = 0;
            for (let j = 0; j < blockSize; j++) {
                sum = sum + Math.abs(rawData[blockStart + j]);
            }
            filteredData.push(sum / blockSize);
        }

        const multiplier = Math.pow(Math.max(...filteredData), -1);
        const normalizedData = filteredData.map(n => n * multiplier);

        const waveform = new Uint8Array(normalizedData.map(n => Math.floor(100 * n)));
        return waveform;
    }
    catch (e) {
        logger?.debug('Failed to generate waveform: ' + e);
    }
}
export const toReadable = (buffer) => {
    const readable = new Readable({ read: () => { } });
    readable.push(buffer);
    readable.push(null);
    return readable;
};
export const toBuffer = async (stream, { maxBytes = 0 } = {}) => {
    const chunks = [];
    let total = 0;
    try {
        for await (const chunk of stream) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            total += buffer.length;
            if (maxBytes > 0 && total > maxBytes) {
                throw new Boom(`media exceeds the ${maxBytes} byte limit`, { statusCode: 413 });
            }
            chunks.push(buffer);
        }
    }
    finally {
        stream.destroy?.();
    }
    return Buffer.concat(chunks);
};
export const getStream = async (item, opts) => {
    if (Buffer.isBuffer(item)) {
        return { stream: toReadable(item), type: 'buffer' };
    }
    if ('stream' in item) {
        return { stream: item.stream, type: 'readable' };
    }
    const urlStr = item.url.toString().trim();
    if (urlStr.toLowerCase().startsWith('data:')) {
        const buffer = Buffer.from(urlStr.split(',')[1], 'base64');
        return { stream: toReadable(buffer), type: 'buffer' };
    }
    if (/^https?:\/\//i.test(urlStr)) {
        return { stream: await getHttpStream(urlStr, opts), type: 'remote' };
    }
    return { stream: createReadStream(urlStr), type: 'file' };
};

export async function generateThumbnail(file, mediaType, options) {
    let thumbnail;
    let originalImageDimensions;
    let duration;
    if (mediaType === 'image') {
        const { buffer, original } = await extractImageThumb(file);
        thumbnail = buffer.toString('base64');
        if (original.width && original.height) {
            originalImageDimensions = {
                width: original.width,
                height: original.height
            };
        }
    }
    else if (mediaType === 'video') {
        try {
            const buff = await extractVideoThumb(file, '00:00:00', { width: 32, height: 32 });
            thumbnail = buff.toString('base64');
        }
        catch (err) {
            options.logger?.debug('could not generate video thumb: ' + err);
        }
        try {
            const info = await probeVideo(file);
            if (info.width && info.height) {
                originalImageDimensions = {
                    width: info.width,
                    height: info.height
                };
            }
            duration = info.duration;
        }
        catch (err) {
            options.logger?.debug('could not probe video: ' + err);
        }
    }
    return {
        thumbnail,
        originalImageDimensions,
        duration
    };
}
const MAX_MEDIA_REDIRECTS = 5;
const MAX_DEFAULT_REDIRECTS = 20;
const isFetchDispatcher = (agent) => typeof agent?.dispatch === 'function';
const getHttpStreamWithNodeHttp = async (url, options) => {
    const { agent, isAllowedRedirect } = options;
    let current = new URL(url.toString());
    const initialOrigin = current.origin;
    const maxRedirects = isAllowedRedirect ? MAX_MEDIA_REDIRECTS : MAX_DEFAULT_REDIRECTS;
    for (let redirects = 0; ; redirects++) {
        if (current.protocol !== 'https:' && current.protocol !== 'http:') {
            throw new Boom(`Unsupported protocol in ${current.protocol}`, { statusCode: 400, data: { url } });
        }
        const headers = new Headers(options.headers);
        if (current.origin !== initialOrigin) {
            headers.delete('authorization');
            headers.delete('cookie');
            headers.delete('proxy-authorization');
        }
        const requestHeaders = {};
        headers.forEach((value, key) => {
            requestHeaders[key] = value;
        });
        const httpModule = current.protocol === 'https:' ? await import('https') : await import('http');
        const res = await new Promise((resolve, reject) => {
            let settled = false;
            let responseRef;
            const request = httpModule.request(current, {
                method: 'GET',
                headers: requestHeaders,
                agent,
                signal: options.signal ?? undefined
            }, response => {
                settled = true;
                responseRef = response;
                response.on('close', () => {
                    if (!response.complete) {
                        request.destroy();
                    }
                });
                resolve(response);
            });
            request.on('error', err => {
                if (!settled) {
                    settled = true;
                    reject(err);
                }
                else if (responseRef && !responseRef.destroyed) {
                    responseRef.destroy(err);
                }
            });
            request.on('close', () => {
                if (!settled) {
                    settled = true;
                    reject(new Boom('Media request closed without a response', { statusCode: 502 }));
                }
            });
            request.end();
        });
        const status = res.statusCode ?? 0;
        const locationHeader = res.headers.location;
        const location = Array.isArray(locationHeader) ? locationHeader[0] : locationHeader;
        if ([301, 302, 303, 307, 308].includes(status) && location) {
            res.resume();
            const next = new URL(location, current);
            if (redirects >= maxRedirects || (isAllowedRedirect && !isAllowedRedirect(next))) {
                throw new Boom(isAllowedRedirect ? 'Media redirect is not allowed' : `Too many redirects fetching ${url}`, {
                    statusCode: 400,
                    data: { url: next.host }
                });
            }
            current = next;
            continue;
        }
        if (status < 200 || status >= 300) {
            res.resume();
            throw new Boom(`Failed to fetch stream from ${url}`, {
                statusCode: status >= 400 ? status : 502,
                data: { url, status }
            });
        }
        res.statusCode = status;
        return res;
    }
};
export const getHttpStream = async (url, options = {}) => {
    const { isAllowedRedirect, agent } = options;
    if (agent && !isFetchDispatcher(agent)) {
        return getHttpStreamWithNodeHttp(url, { ...options, agent });
    }
    const dispatcher = options.dispatcher ?? (isFetchDispatcher(agent) ? agent : undefined);
    let current = new URL(url.toString());
    const initialOrigin = current.origin;
    let response;
    for (let redirects = 0; ; redirects++) {
        const headers = new Headers(options.headers);
        if (current.origin !== initialOrigin) {
            headers.delete('authorization');
            headers.delete('cookie');
            headers.delete('proxy-authorization');
        }
        response = await fetch(current.toString(), {
            dispatcher,
            method: 'GET',
            headers,
            signal: options.signal,
            redirect: isAllowedRedirect ? 'manual' : 'follow'
        });
        const location = response.headers.get('location');
        if (!isAllowedRedirect || ![301, 302, 303, 307, 308].includes(response.status) || !location) {
            break;
        }
        await response.body?.cancel();
        const next = new URL(location, current);
        if (redirects >= MAX_MEDIA_REDIRECTS || !isAllowedRedirect(next)) {
            throw new Boom('Media redirect is not allowed', { statusCode: 400, data: { url: next.host } });
        }
        current = next;
    }
    if (!response.ok) {
        throw new Boom(`Failed to fetch stream from ${url}`, { statusCode: response.status, data: { url } });
    }
    const stream = response.body instanceof Readable ? response.body : Readable.fromWeb(response.body);
    stream.statusCode = response.status;
    stream.headers = Object.fromEntries(response.headers.entries());
    return stream;
};

const remuxVideoFaststartIfNeeded = async (filePath, logger) => {
    const file = await fs.open(filePath, 'r');
    let needsRemux = false;
    try {
        const source = await fileSource(file);
        const boxes = await readMp4Boxes(source, 0, source.size, newMp4BoxBudget());
        const moov = boxes.find(box => box.type === 'moov');
        const mdat = boxes.find(box => box.type === 'mdat');
        needsRemux = !!moov && !!mdat && moov.start > mdat.start;
    }
    finally {
        await file.close();
    }
    if (!needsRemux) {
        return undefined;
    }
    const outputPath = filePath + '-faststart.mp4';
    const code = await new Promise((resolve) => {
        const ffmpeg = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-i', filePath, '-c', 'copy', '-movflags', '+faststart', outputPath], { stdio: ['ignore', 'ignore', 'pipe'] });
        ffmpeg.stderr.on('data', () => {});
        ffmpeg.once('error', () => resolve(-1));
        ffmpeg.once('close', resolve);
    });
    if (code !== 0) {
        await fs.unlink(outputPath).catch(() => {});
        logger?.warn('video faststart remux failed, uploading the original file');
        return undefined;
    }
    const stat = await fs.stat(outputPath).catch(() => undefined);
    if (!stat?.size) {
        await fs.unlink(outputPath).catch(() => {});
        return undefined;
    }
    return outputPath;
};
export const encryptedStream = async (media, mediaType, { logger, saveOriginalFileIfRequired, opts } = {}, hkdfInfo) => {
    let { stream, type } = await getStream(media, opts);
    const videoTempPaths = [];
    if (mediaType === 'video') {
        try {
            const collectedPath = join(getTmpFilesDirectory(), mediaType + generateMessageIDV2() + '-input');
            videoTempPaths.push(collectedPath);
            const collected = createWriteStream(collectedPath);
            let collectedLength = 0;
            for await (const data of stream) {
                collectedLength += data.length;
                if (type === 'remote' && opts?.maxContentLength && collectedLength > opts.maxContentLength) {
                    collected.destroy();
                    throw new Boom(`content length exceeded when encrypting "${type}"`, { data: { media, type } });
                }
                if (!collected.write(data)) {
                    await once(collected, 'drain');
                }
            }
            collected.end();
            await once(collected, 'finish');
            const remuxedPath = await remuxVideoFaststartIfNeeded(collectedPath, logger).catch(() => undefined);
            if (remuxedPath) {
                videoTempPaths.push(remuxedPath);
            }
            stream = createReadStream(remuxedPath || collectedPath);
        }
        catch (error) {
            for (const tempPath of videoTempPaths) {
                await fs.unlink(tempPath).catch(() => {});
            }
            throw error;
        }
    }
    logger?.debug('fetched media stream');
    const mediaKey = Crypto.randomBytes(32);
    const { cipherKey, iv, macKey } = await getMediaKeys(mediaKey, mediaType, hkdfInfo);
    const encFilePath = join(getTmpFilesDirectory(), mediaType + generateMessageIDV2() + '-enc');
    const encFileWriteStream = createWriteStream(encFilePath);
    let originalFileStream;
    let originalFilePath;
    if (saveOriginalFileIfRequired) {
        originalFilePath = join(getTmpFilesDirectory(), mediaType + generateMessageIDV2() + '-original');
        originalFileStream = createWriteStream(originalFilePath);
    }
    let fileLength = 0;
    const aes = Crypto.createCipheriv('aes-256-cbc', cipherKey, iv);
    const hmac = Crypto.createHmac('sha256', macKey).update(iv);
    const sha256Plain = Crypto.createHash('sha256');
    const sha256Enc = Crypto.createHash('sha256');
    const onChunk = async (buff) => {
        sha256Enc.update(buff);
        hmac.update(buff);

        if (!encFileWriteStream.write(buff)) {
            await once(encFileWriteStream, 'drain');
        }
    };
    try {
        for await (const data of stream) {
            fileLength += data.length;
            if (type === 'remote' &&
                opts?.maxContentLength &&
                fileLength > opts.maxContentLength) {
                throw new Boom(`content length exceeded when encrypting "${type}"`, {
                    data: { media, type }
                });
            }
            if (originalFileStream) {
                if (!originalFileStream.write(data)) {
                    await once(originalFileStream, 'drain');
                }
            }
            sha256Plain.update(data);
            await onChunk(aes.update(data));
        }
        await onChunk(aes.final());
        const mac = hmac.digest().slice(0, 10);
        sha256Enc.update(mac);
        const fileSha256 = sha256Plain.digest();
        const fileEncSha256 = sha256Enc.digest();
        encFileWriteStream.write(mac);
        const encFinishPromise = once(encFileWriteStream, 'finish');
        const originalFinishPromise = originalFileStream ? once(originalFileStream, 'finish') : Promise.resolve();
        encFileWriteStream.end();
        originalFileStream?.end?.();
        stream.destroy();

        await encFinishPromise;
        await originalFinishPromise;
        for (const tempPath of videoTempPaths) {
            await fs.unlink(tempPath).catch(() => {});
        }
        logger?.debug('encrypted data successfully');
        return {
            mediaKey,
            originalFilePath,
            encFilePath,
            mac,
            fileEncSha256,
            fileSha256,
            fileLength
        };
    }
    catch (error) {

        encFileWriteStream.destroy();
        originalFileStream?.destroy?.();
        aes.destroy();
        hmac.destroy();
        sha256Plain.destroy();
        sha256Enc.destroy();
        stream.destroy();
        for (const tempPath of videoTempPaths) {
            await fs.unlink(tempPath).catch(() => {});
        }
        try {
            await fs.unlink(encFilePath);
            if (originalFilePath) {
                await fs.unlink(originalFilePath);
            }
        }
        catch (err) {
            logger?.error({ err }, 'failed deleting tmp files');
        }
        throw error;
    }
};
export const DEF_MEDIA_HOST = 'mmg.whatsapp.net';
const AES_CHUNK_SIZE = 16;
const MEDIA_MAC_SIZE = 10;
const toSmallestChunkSize = (num) => {
    return Math.floor(num / AES_CHUNK_SIZE) * AES_CHUNK_SIZE;
};
const PLACEHOLDER_MEDIA_HOST = 'a.whatsapp.net';
const MEDIA_HOST_DOMAIN = 'whatsapp.net';
export const isWhatsAppMediaHost = (host) => {
    const hostname = host.toLowerCase();
    return hostname !== PLACEHOLDER_MEDIA_HOST &&
        (hostname === MEDIA_HOST_DOMAIN || hostname.endsWith(`.${MEDIA_HOST_DOMAIN}`));
};
const parseTrustedMediaUrl = (value, explicitHost) => {
    let parsed;
    try {
        parsed = new URL(value);
    }
    catch {
        throw new Boom('Invalid media URL', { statusCode: 400 });
    }
    const hostAllowed = explicitHost ? parsed.host === explicitHost : isWhatsAppMediaHost(parsed.hostname);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || (!explicitHost && parsed.port) || !hostAllowed) {
        throw new Boom('Untrusted media URL', { statusCode: 400 });
    }
    return parsed;
};
export const getUrlFromDirectPath = (directPath, host = DEF_MEDIA_HOST) => {
    if (typeof directPath !== 'string' || !directPath.startsWith('/') || directPath.startsWith('//') || directPath.includes('\\')) {
        throw new Boom('Invalid media directPath', { statusCode: 400 });
    }
    return parseTrustedMediaUrl(`https://${host}${directPath}`, host === DEF_MEDIA_HOST || isWhatsAppMediaHost(host) ? undefined : host).toString();
};
const extractHost = (url) => {
    if (!url)
        return undefined;
    try {
        const parsed = new URL(url);
        return isWhatsAppMediaHost(parsed.hostname) && !parsed.port && !parsed.username && !parsed.password ? parsed.host : undefined;
    }
    catch {
        return undefined;
    }
};
export const downloadContentFromMessage = async ({ mediaKey, directPath, url }, type, opts = {}) => {
    const fallbackHost = opts.host ?? extractHost(url) ?? DEF_MEDIA_HOST;
    const downloadUrl = directPath ? getUrlFromDirectPath(directPath, fallbackHost) : parseTrustedMediaUrl(url, opts.host).toString();
    const keys = await getMediaKeys(mediaKey, type);
    return downloadEncryptedContent(downloadUrl, keys, opts);
};
export const downloadEncryptedContent = async (downloadUrl, { cipherKey, iv, macKey }, { startByte, endByte, options, host, agent } = {}) => {
    let bytesFetched = 0;
    let startChunk = 0;
    let firstBlockIsIV = false;

    if (startByte) {
        const chunk = toSmallestChunkSize(startByte || 0);
        if (chunk) {
            startChunk = chunk - AES_CHUNK_SIZE;
            bytesFetched = chunk;
            firstBlockIsIV = true;
        }
    }
    const endChunk = endByte ? toSmallestChunkSize(endByte || 0) + AES_CHUNK_SIZE : undefined;
    const headersInit = options?.headers ? options.headers : undefined;
    const headers = {
        ...(headersInit
            ? Array.isArray(headersInit)
                ? Object.fromEntries(headersInit)
                : headersInit
            : {}),
        Origin: DEFAULT_ORIGIN
    };
    for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === 'range') {
            delete headers[name];
        }
    }
    if (startChunk || endChunk) {
        headers.Range = `bytes=${startChunk}-`;
        if (endChunk) {
            headers.Range += endChunk;
        }
    }

    const initialHost = new URL(downloadUrl).host;
    const fetched = await getHttpStream(downloadUrl, {
        ...(options || {}),
        ...(agent ? { agent } : {}),
        headers,
        isAllowedRedirect: next => {
            if (next.protocol !== 'https:' || next.username || next.password) {
                return false;
            }
            if (next.host === initialHost) {
                return true;
            }
            try {
                return !parseTrustedMediaUrl(next.toString(), host).port;
            }
            catch {
                return false;
            }
        }
    });
    if (startChunk || endChunk) {
        const contentRange = fetched.headers?.['content-range'];
        const match = typeof contentRange === 'string' ? contentRange.match(/^bytes (\d+)-(\d+)\/(\d+|\*)$/) : null;
        if (fetched.statusCode !== 206 || !match || Number(match[1]) !== startChunk) {
            fetched.destroy?.();
            throw new Boom('Media range response is invalid', { statusCode: 502 });
        }
    }
    let remainingBytes = Buffer.from([]);
    let macHoldback = Buffer.from([]);
    const verifyMac = Boolean(macKey && !startByte && !endByte);
    const hmac = verifyMac ? Crypto.createHmac('sha256', macKey).update(iv) : undefined;
    const pendingPlaintext = verifyMac ? [] : null;
    let aes;
    const pushBytes = (bytes, push) => {
        if (startByte || endByte) {
            const start = bytesFetched >= startByte ? undefined : Math.max(startByte - bytesFetched, 0);
            const end = !endByte || bytesFetched + bytes.length < endByte ? undefined : Math.max(endByte - bytesFetched, 0);
            push(bytes.slice(start, end));
            bytesFetched += bytes.length;
        }
        else {
            push(bytes);
        }
    };
    const output = new Transform({
        transform(chunk, _, callback) {
            if (hmac) {
                macHoldback = Buffer.concat([macHoldback, chunk]);
                if (macHoldback.length > MEDIA_MAC_SIZE) {
                    hmac.update(macHoldback.subarray(0, macHoldback.length - MEDIA_MAC_SIZE));
                    macHoldback = macHoldback.subarray(macHoldback.length - MEDIA_MAC_SIZE);
                }
            }
            let data = remainingBytes.length ? Buffer.concat([remainingBytes, chunk]) : chunk;
            const decryptLength = toSmallestChunkSize(data.length);
            remainingBytes = data.slice(decryptLength);
            data = data.slice(0, decryptLength);
            if (!aes) {
                if (firstBlockIsIV && data.length < AES_CHUNK_SIZE) {
                    callback();
                    return;
                }
                let ivValue = iv;
                if (firstBlockIsIV) {
                    ivValue = data.slice(0, AES_CHUNK_SIZE);
                    data = data.slice(AES_CHUNK_SIZE);
                }
                aes = Crypto.createDecipheriv('aes-256-cbc', cipherKey, ivValue);
                if (endByte) {
                    aes.setAutoPadding(false);
                }
            }
            try {
                const plaintext = aes.update(data);
                if (pendingPlaintext) {
                    if (plaintext.length) {
                        pendingPlaintext.push(plaintext);
                    }
                }
                else {
                    pushBytes(plaintext, b => this.push(b));
                }
                callback();
            }
            catch (error) {
                callback(error);
            }
        },
        final(callback) {
            try {
                if (!aes) {
                    throw new Boom('Empty media download', { statusCode: 502 });
                }
                if (hmac) {
                    const expectedMac = hmac.digest().subarray(0, MEDIA_MAC_SIZE);
                    if (macHoldback.length !== MEDIA_MAC_SIZE || !Crypto.timingSafeEqual(macHoldback, expectedMac)) {
                        throw new Boom('Media MAC mismatch', { statusCode: 422 });
                    }
                }
                const finalChunk = aes.final();
                if (pendingPlaintext) {
                    for (const plaintext of pendingPlaintext) {
                        this.push(plaintext);
                    }
                    pendingPlaintext.length = 0;
                    if (finalChunk.length) {
                        this.push(finalChunk);
                    }
                }
                else {
                    pushBytes(finalChunk, b => this.push(b));
                }
                callback();
            }
            catch (error) {
                if (pendingPlaintext) {
                    pendingPlaintext.length = 0;
                }
                callback(error);
            }
        }
    });
    pipeline(fetched, output, () => { });
    return output;
};
export function extensionForMediaMessage(message) {
    const getExtension = (mimetype) => mimetype.split(';')[0]?.split('/')[1];
    const type = Object.keys(message)[0];
    let extension;
    if (type === 'locationMessage' || type === 'liveLocationMessage' || type === 'productMessage') {
        extension = '.jpeg';
    }
    else {
        const messageContent = message[type];
        extension = getExtension(messageContent.mimetype);
    }
    return extension;
}
const isNodeRuntime = () => {
    return (typeof process !== 'undefined' &&
        process.versions?.node !== null &&
        typeof process.versions.bun === 'undefined' &&
        typeof globalThis.Deno === 'undefined');
};
const isAllowedUploadUrl = (value, allowedHosts) => {
    try {
        const parsed = new URL(value);
        return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
            ((!parsed.port && isWhatsAppMediaHost(parsed.hostname)) || allowedHosts?.includes(parsed.host));
    }
    catch {
        return false;
    }
};
const sanitizeUploadRedirect = (value, current, allowedHosts) => {
    const next = new URL(value, current);
    if (!isAllowedUploadUrl(next.toString(), allowedHosts)) {
        throw new Boom('Media upload redirect is not allowed', { statusCode: 400 });
    }
    if (next.origin !== new URL(current).origin) {
        next.searchParams.delete('auth');
        next.searchParams.delete('token');
    }
    return next.toString();
};
export const uploadWithNodeHttp = async ({ url, filePath, headers, timeoutMs, agent, allowedHosts }, redirectCount = 0) => {
    if (!isAllowedUploadUrl(url, allowedHosts)) {
        throw new Boom('Untrusted media upload URL', { statusCode: 400 });
    }
    if (redirectCount > 5) {
        throw new Error('Too many redirects');
    }
    const parsedUrl = new URL(url);
    const httpModule = parsedUrl.protocol === 'https:' ? await import('https') : await import('http');

    const fileStats = await fs.stat(filePath);
    const fileSize = fileStats.size;
    return new Promise((resolve, reject) => {
        const req = httpModule.request({
            hostname: parsedUrl.hostname,
            port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
            path: parsedUrl.pathname + parsedUrl.search,
            method: 'POST',
            headers: {
                ...headers,
                'Content-Length': fileSize
            },
            agent,
            timeout: timeoutMs
        }, res => {

            if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                res.resume();
                const newUrl = sanitizeUploadRedirect(res.headers.location, url, allowedHosts);
                resolve(uploadWithNodeHttp({
                    url: newUrl,
                    filePath,
                    headers,
                    timeoutMs,
                    agent,
                    allowedHosts
                }, redirectCount + 1));
                return;
            }
            let body = '';
            res.on('data', chunk => (body += chunk));
            res.on('end', () => {
                try {
                    resolve(JSON.parse(body));
                }
                catch {
                    resolve(undefined);
                }
            });
        });
        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Upload timeout'));
        });
        const stream = createReadStream(filePath);
        stream.pipe(req);
        stream.on('error', err => {
            req.destroy();
            reject(err);
        });
    });
};
const uploadWithFetch = async ({ url, filePath, headers, timeoutMs, agent, allowedHosts }) => {
    if (agent && !isFetchDispatcher(agent)) {
        return uploadWithNodeHttp({ url, filePath, headers, timeoutMs, agent, allowedHosts });
    }
    let current = url;
    for (let redirects = 0; ; redirects++) {
        if (!isAllowedUploadUrl(current, allowedHosts)) {
            throw new Boom('Untrusted media upload URL', { statusCode: 400 });
        }
        const nodeStream = createReadStream(filePath);
        const webStream = Readable.toWeb(nodeStream);
        const dispatcher = typeof agent?.dispatch === 'function' ? agent : undefined;
        const response = await fetch(current, {
            ...(dispatcher ? { dispatcher } : {}),
            method: 'POST',
            body: webStream,
            headers,
            duplex: 'half',
            redirect: 'manual',
            signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined
        });
        const location = response.headers.get('location');
        if ([301, 302, 303, 307, 308].includes(response.status) && location) {
            await response.body?.cancel();
            if (redirects >= 5) {
                throw new Error('Too many redirects');
            }
            current = sanitizeUploadRedirect(location, current, allowedHosts);
            continue;
        }
        try {
            return (await response.json());
        }
        catch {
            return undefined;
        }
    }
};
const uploadMedia = async (params, logger) => {
    if (isNodeRuntime()) {
        logger?.debug('Using Node.js https module for upload (avoids undici buffering bug)');
        return uploadWithNodeHttp(params);
    }
    else {
        logger?.debug('Using web-standard Fetch API for upload');
        return uploadWithFetch(params);
    }
};
export const getWAUploadToServer = ({ customUploadHosts, fetchAgent, logger, options }, refreshMediaConn) => {
    return async (filePath, { mediaType, fileEncSha256B64, timeoutMs, newsletter }) => {
        let uploadInfo = await refreshMediaConn(false);
        const customHosts = (customUploadHosts || []).map(host => typeof host === 'string' ? { hostname: host } : host);
        const buildHosts = () => [...customHosts, ...(uploadInfo.hosts || []).filter(host => isWhatsAppMediaHost(String(host.hostname || '').toLowerCase()))];
        let hosts = buildHosts();
        const allowedHosts = customHosts.map(host => host.hostname);
        fileEncSha256B64 = encodeBase64EncodedStringForUpload(fileEncSha256B64);
        const customHeaders = (() => {
            const hdrs = options?.headers;
            if (!hdrs)
                return {};
            return Array.isArray(hdrs) ? Object.fromEntries(hdrs) : hdrs;
        })();
        const headers = {
            ...customHeaders,
            'Content-Type': 'application/octet-stream',
            Origin: DEFAULT_ORIGIN
        };
        const tried = new Set();
        let refreshed = false;
        while (hosts.length) {
            const { hostname } = hosts.shift();
            if (!hostname || tried.has(hostname)) {
                continue;
            }
            tried.add(hostname);
            logger.debug(`uploading to "${hostname}"`);
            const auth = encodeURIComponent(uploadInfo.auth);
            const mediaPathMap = newsletter ? NEWSLETTER_MEDIA_PATH_MAP : MEDIA_PATH_MAP;
            const serverThumb = newsletter ? '&server_thumb_gen=1' : '';
            const url = `https://${hostname}${mediaPathMap[mediaType]}/${fileEncSha256B64}?auth=${auth}&token=${fileEncSha256B64}${serverThumb}`;
            let result;
            try {
                result = await uploadMedia({
                    url,
                    filePath,
                    headers,
                    timeoutMs: Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : UPLOAD_TIMEOUT,
                    agent: fetchAgent,
                    allowedHosts
                }, logger);
                if (result?.url || result?.direct_path) {
                    return {
                        mediaUrl: result.url,
                        directPath: result.direct_path,
                        meta_hmac: result.meta_hmac,
                        handle: result.handle,
                        fbid: result.fbid,
                        ts: result.ts,
                        thumbnailDirectPath: result.thumbnail_info?.thumbnail_direct_path,
                        thumbnailSha256: result.thumbnail_info?.thumbnail_sha256
                    };
                }
                throw new Error(`upload failed, reason: ${JSON.stringify(result)}`);
            }
            catch (error) {
                logger.warn({ trace: error?.stack, uploadResult: result }, `Error in uploading to ${hostname}${hosts.length ? ', retrying...' : ''}`);
                if (!hosts.length && !refreshed) {
                    refreshed = true;
                    uploadInfo = await refreshMediaConn(true);
                    hosts = buildHosts().filter(host => !tried.has(host.hostname));
                }
            }
        }
        throw new Boom('Media upload failed on all hosts', { statusCode: 500 });
    };
};
const getMediaRetryKey = (mediaKey) => {
    return hkdf(mediaKey, 32, { info: 'WhatsApp Media Retry Notification' });
};

export const encryptMediaRetryRequest = (key, mediaKey, meId) => {
    const recp = { stanzaId: key.id };
    const recpBuffer = proto.ServerErrorReceipt.encode(recp).finish();
    const iv = Crypto.randomBytes(12);
    const retryKey = getMediaRetryKey(mediaKey);
    const ciphertext = aesEncryptGCM(recpBuffer, retryKey, iv, Buffer.from(key.id));
    const req = {
        tag: 'receipt',
        attrs: {
            id: key.id,
            to: jidNormalizedUser(meId),
            type: 'server-error'
        },
        content: [

            {
                tag: 'encrypt',
                attrs: {},
                content: [
                    { tag: 'enc_p', attrs: {}, content: ciphertext },
                    { tag: 'enc_iv', attrs: {}, content: iv }
                ]
            },
            {
                tag: 'rmr',
                attrs: {
                    jid: key.remoteJid,
                    from_me: (!!key.fromMe).toString(),

                    participant: key.participant || undefined
                }
            }
        ]
    };
    return req;
};
export const decodeMediaRetryNode = (node) => {
    const rmrNode = getBinaryNodeChild(node, 'rmr');
    const event = {
        key: {
            id: node.attrs.id,
            remoteJid: rmrNode.attrs.jid,
            fromMe: rmrNode.attrs.from_me === 'true',
            participant: rmrNode.attrs.participant
        }
    };
    const errorNode = getBinaryNodeChild(node, 'error');
    if (errorNode) {
        const errorCode = +errorNode.attrs.code;
        event.error = new Boom(`Failed to re-upload media (${errorCode})`, {
            data: errorNode.attrs,
            statusCode: getStatusCodeForMediaRetry(errorCode)
        });
    }
    else {
        const encryptedInfoNode = getBinaryNodeChild(node, 'encrypt');
        const ciphertext = getBinaryNodeChildBuffer(encryptedInfoNode, 'enc_p');
        const iv = getBinaryNodeChildBuffer(encryptedInfoNode, 'enc_iv');
        if (ciphertext && iv) {
            event.media = { ciphertext, iv };
        }
        else {
            event.error = new Boom('Failed to re-upload media (missing ciphertext)', { statusCode: 404 });
        }
    }
    return event;
};
export const decryptMediaRetryData = ({ ciphertext, iv }, mediaKey, msgId) => {
    const retryKey = getMediaRetryKey(mediaKey);
    const plaintext = aesDecryptGCM(ciphertext, retryKey, iv, Buffer.from(msgId));
    return proto.MediaRetryNotification.decode(plaintext);
};
export const getStatusCodeForMediaRetry = (code) => MEDIA_RETRY_STATUS_MAP[code];
const MEDIA_RETRY_STATUS_MAP = {
    [proto.MediaRetryNotification.ResultType.SUCCESS]: 200,
    [proto.MediaRetryNotification.ResultType.DECRYPTION_ERROR]: 412,
    [proto.MediaRetryNotification.ResultType.NOT_FOUND]: 404,
    [proto.MediaRetryNotification.ResultType.GENERAL_ERROR]: 418
};

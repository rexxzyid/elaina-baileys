/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { randomBytes } from 'crypto';
import { URL } from 'url';
import { Boom } from '@hapi/boom';
import { proto } from '../../../WAProto/index.js';
import { normalizeMessageContent, prepareWAMessageMedia } from '../build.js';
import { mediaInput } from '../../media/input.js';
import { STICKER_MIMETYPES } from '../../media/sniff.js';
import { MAX_AUDIO_INPUT_BYTES, MAX_TRANSCODE_INPUT_BYTES, STICKER_SIZE } from '../../media/constants.js';
import { downloadContentFromMessage, toBuffer } from '../../media/wa-media.js';
import { imageToWebp } from '../../media/transcode/image.js';
import { videoToWebp } from '../../media/transcode/video.js';
import { prepareAudio } from '../../media/transcode/audio.js';

const withMediaDomainInfo = message => {
    if (!message?.mediaKey) {
        return message;
    }
    message.contextInfo = {
        ...(message.contextInfo || {}),
        mediaDomainInfo: {
            mediaKeyDomain: proto.MediaKeyDomain.MEDIA_KEY_DOMAIN_E2EE,
            e2EeMediaKey: message.mediaKey
        }
    };
    return message;
};

const isBinary = value => Buffer.isBuffer(value) || value instanceof Uint8Array;

const isStream = value => !!value && typeof value === 'object' && typeof value.pipe === 'function';

const isMessageLike = value => !!value && typeof value === 'object' && !isBinary(value) && !isStream(value) && !(value instanceof URL);

const messageContent = value => {
    if (!isMessageLike(value)) {
        return undefined;
    }
    const message = value.message ?? value;
    if (!message || typeof message !== 'object' || isBinary(message) || isStream(message)) {
        return undefined;
    }
    return normalizeMessageContent(message);
};

const mediaField = (value, field) => {
    const content = messageContent(value);
    return content && typeof content === 'object' ? content[field] : undefined;
};

const downloadMessageMedia = async (message, type, options) => {
    if (!message?.mediaKey || !(message.directPath || message.url)) {
        throw new Boom(`quoted ${type} has no mediaKey/url; pass the media itself instead`, { statusCode: 400 });
    }
    const stream = await downloadContentFromMessage(message, type, { options: options.options ?? {} });
    return toBuffer(stream, { maxBytes: type === 'audio' ? MAX_AUDIO_INPUT_BYTES : MAX_TRANSCODE_INPUT_BYTES });
};

const reuseSticker = stickerMessage => {
    if (!stickerMessage?.mediaKey || !(stickerMessage.directPath || stickerMessage.url)) {
        throw new Boom('quoted sticker has no mediaKey/url; pass the sticker media itself instead', { statusCode: 400 });
    }
    return {
        ...stickerMessage,
        stickerSentTs: stickerMessage.stickerSentTs ?? Date.now()
    };
};

const reusableAudio = audioMessage => {
    if (!audioMessage?.mediaKey || !(audioMessage.directPath || audioMessage.url)) {
        return undefined;
    }
    return {
        ...audioMessage,
        ptt: false,
        viewOnce: false
    };
};

const directMedia = (value, mimetype) => isMessageLike(value)
    && value.mediaKey
    && (value.url || value.directPath)
    && (!mimetype || String(value.mimetype ?? '').toLowerCase().startsWith(mimetype))
    ? value
    : undefined;

const directSticker = value => isMessageLike(value)
    && value.mediaKey
    && (value.url || value.directPath)
    && STICKER_MIMETYPES.has(String(value.mimetype ?? 'image/webp').toLowerCase())
    ? value
    : undefined;

const quotedAudioOf = value => directMedia(value, 'audio/')
    ?? mediaField(value, 'audioMessage')
    ?? mediaField(value, 'stickerMessage')?.audioMessage;

export const buildAudioStickerMessage = (stickerMessage, audioMessage, options = {}) => {
    if (!stickerMessage || !audioMessage) {
        throw new Boom('buildAudioStickerMessage needs stickerMessage and audioMessage', { statusCode: 400 });
    }
    const sticker = {
        ...stickerMessage,
        emojis: stickerMessage.emojis ?? '🔊',
        audioMessage: withMediaDomainInfo(audioMessage)
    };
    withMediaDomainInfo(sticker);
    return {
        messageContextInfo: {
            messageSecret: options.messageSecret || randomBytes(32)
        },
        audioStickerMessage: {
            message: { stickerMessage: sticker }
        }
    };
};

export const prepareAudioStickerMessage = async (input, options = {}) => {
    const content = { ...input };
    const quoted = content.quoted ?? content.reply;

    if (quoted != null) {
        const inner = messageContent(quoted) ?? {};
        if (content.sticker == null && content.image == null && content.video == null) {
            if (inner.stickerMessage) {
                content.sticker = quoted;
            }
            else if (inner.imageMessage) {
                content.image = quoted;
            }
            else if (inner.videoMessage) {
                content.video = quoted;
            }
        }
        if (content.audio == null && content.audioUrl == null && (inner.audioMessage || inner.stickerMessage?.audioMessage)) {
            content.audio = quoted;
        }
    }

    const kinds = ['sticker', 'image', 'video'].filter(kind => content?.[kind] != null);
    if (kinds.length !== 1) {
        throw new Boom('sendStAudioMessage needs exactly one of { sticker, image, video }', { statusCode: 400 });
    }

    const audioSource = content.audio ?? content.audioUrl;
    const stickerOptions = { ...content.stickerOptions };
    const audioOptions = { ...content.audioOptions };
    stickerOptions.mimetype ||= 'image/webp';
    if (!STICKER_MIMETYPES.has(stickerOptions.mimetype.toLowerCase())) {
        throw new Boom('audio sticker media must be image/webp or application/was', { statusCode: 400 });
    }

    const kind = kinds[0];
    const source = content[kind];
    let stickerMessage;
    let audioMessage;
    let isAnimated = true;
    let derivedAudio = audioSource;

    if (kind === 'sticker') {
        const existing = mediaField(source, 'stickerMessage') ?? directSticker(source);
        if (existing) {
            stickerMessage = reuseSticker(existing);
        }
        else {
            const visual = mediaInput(source);
            stickerMessage = (await prepareWAMessageMedia({
                sticker: visual,
                isAnimated,
                ...stickerOptions
            }, options)).stickerMessage;
        }
    }
    else if (kind === 'video') {
        let videoBuffer;
        const existing = mediaField(source, 'videoMessage');
        if (existing) {
            videoBuffer = await downloadMessageMedia(existing, 'video', options);
            isAnimated = true;
        }
        const visual = await videoToWebp(videoBuffer ?? source, options);
        stickerOptions.mimetype = 'image/webp';
        stickerOptions.width = STICKER_SIZE;
        stickerOptions.height = STICKER_SIZE;
        stickerMessage = (await prepareWAMessageMedia({
            sticker: visual,
            isAnimated,
            ...stickerOptions
        }, options)).stickerMessage;
        if (derivedAudio == null) {
            derivedAudio = videoBuffer ?? source;
        }
    }
    else {
        const existing = mediaField(source, 'imageMessage');
        const image = existing ? await downloadMessageMedia(existing, 'image', options) : source;
        const converted = await imageToWebp(image, options);
        isAnimated = converted.isAnimated;
        stickerOptions.mimetype = 'image/webp';
        if (converted.isVideo) {
            stickerOptions.width = STICKER_SIZE;
            stickerOptions.height = STICKER_SIZE;
        }
        stickerMessage = (await prepareWAMessageMedia({
            sticker: converted.buffer,
            isAnimated,
            ...stickerOptions
        }, options)).stickerMessage;
    }

    if (derivedAudio == null) {
        const attached = stickerMessage.audioMessage;
        const reused = reusableAudio(attached);
        if (!reused) {
            throw new Boom('sendStAudioMessage needs { audio }, { audioUrl }, a quoted audio, or a video to take the sound from', { statusCode: 400 });
        }
        audioMessage = reused;
    }
    else {
        const reused = reusableAudio(quotedAudioOf(derivedAudio));
        if (reused) {
            audioMessage = reused;
        }
        else {
            const videoMessage = mediaField(derivedAudio, 'videoMessage');
            const audio = videoMessage ? await downloadMessageMedia(videoMessage, 'video', options) : derivedAudio;
            const preparedAudio = await prepareAudio(audio, audioOptions, options);
            audioMessage = (await prepareWAMessageMedia({
                audio: preparedAudio.media,
                ...preparedAudio.audioOptions,
                ptt: false
            }, options)).audioMessage;
        }
    }

    return buildAudioStickerMessage(stickerMessage, audioMessage);
};

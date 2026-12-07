/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { prepareWAMessageMedia } from '../build.js';
import { mediaInput } from '../../media/input.js';
import { STICKER_MIMETYPES } from '../../media/sniff.js';
import { STICKER_SIZE } from '../../media/constants.js';
import { imageToWebp } from '../../media/transcode/image.js';
import { videoToWebp } from '../../media/transcode/video.js';
import { prepareAudio } from '../../media/transcode/audio.js';

export const prepareAudioStickerMessage = async (content, options = {}) => {
    const kinds = ['sticker', 'image', 'video'].filter(kind => content?.[kind] != null);
    if (kinds.length !== 1) {
        throw new Boom('sendStAudioMessage needs exactly one of { sticker, image, video }', { statusCode: 400 });
    }
    const audio = content.audio ?? content.audioUrl;
    if (audio == null) {
        throw new Boom('sendStAudioMessage needs { audio } or { audioUrl }', { statusCode: 400 });
    }
    const stickerOptions = { ...content.stickerOptions };
    const audioOptions = { ...content.audioOptions };
    stickerOptions.mimetype ||= 'image/webp';
    if (!STICKER_MIMETYPES.has(stickerOptions.mimetype.toLowerCase())) {
        throw new Boom('audio sticker media must be image/webp or application/was', { statusCode: 400 });
    }
    const kind = kinds[0];
    let visual;
    let isAnimated = true;
    if (kind === 'video') {
        visual = await videoToWebp(content[kind], options);
        stickerOptions.mimetype = 'image/webp';
        stickerOptions.width = STICKER_SIZE;
        stickerOptions.height = STICKER_SIZE;
    }
    else if (kind === 'image') {
        const converted = await imageToWebp(content[kind], options);
        visual = converted.buffer;
        isAnimated = converted.isAnimated;
        stickerOptions.mimetype = 'image/webp';
        if (converted.isVideo) {
            stickerOptions.width = STICKER_SIZE;
            stickerOptions.height = STICKER_SIZE;
        }
    }
    else {
        visual = mediaInput(content[kind]);
    }
    const preparedAudio = await prepareAudio(audio, audioOptions, options);
    const [sticker, sound] = await Promise.all([
        prepareWAMessageMedia({
            sticker: visual,
            isAnimated,
            ...stickerOptions
        }, options),
        prepareWAMessageMedia({
            audio: preparedAudio.media,
            ...preparedAudio.audioOptions,
            ptt: false
        }, options)
    ]);
    sticker.stickerMessage.stickerSentTs ??= Date.now();
    sticker.stickerMessage.audioMessage = sound.audioMessage;
    return { audioStickerMessage: { message: sticker } };
};

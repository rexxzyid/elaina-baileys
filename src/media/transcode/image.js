/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { getImageProcessingLibrary, getStream, toBuffer } from '../wa-media.js';
import { mediaInput } from '../input.js';
import { isAnimatedWebp, isIsoBmff, isWebp } from '../sniff.js';
import { STICKER_SIZE, WEBP_QUALITY, MAX_TRANSCODE_INPUT_BYTES } from '../constants.js';
import { videoToWebp } from './video.js';

export const imageToWebp = async (image, options) => {
    const { stream } = await getStream(mediaInput(image), options.options);
    const source = await toBuffer(stream, { maxBytes: MAX_TRANSCODE_INPUT_BYTES });
    if (isWebp(source)) {
        return { buffer: source, isAnimated: isAnimatedWebp(source), isVideo: false };
    }
    if (isIsoBmff(source)) {
        return { buffer: await videoToWebp(source, options), isAnimated: true, isVideo: true };
    }
    const lib = await getImageProcessingLibrary();
    let buffer;
    if (lib.sharp?.default) {
        buffer = await lib.sharp.default(source, { animated: true })
            .resize(STICKER_SIZE, STICKER_SIZE, { fit: 'inside' })
            .webp({ quality: WEBP_QUALITY })
            .toBuffer();
    }
    else if (lib.image?.Transformer) {
        buffer = await new lib.image.Transformer(source)
            .resize(STICKER_SIZE, STICKER_SIZE)
            .webp(WEBP_QUALITY);
    }
    else {
        throw new Boom('image conversion needs sharp or @napi-rs/image', { statusCode: 400 });
    }
    buffer = Buffer.from(buffer);
    return { buffer, isAnimated: isAnimatedWebp(buffer) };
};

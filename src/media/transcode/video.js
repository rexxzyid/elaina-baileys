/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { runFfmpeg } from './ffmpeg.js';
import { STICKER_SIZE, VIDEO_WEBP_QUALITY } from '../constants.js';

const VIDEO_TO_WEBP = [
    '-vf', `format=rgba,scale=${STICKER_SIZE}:${STICKER_SIZE}:force_original_aspect_ratio=decrease,pad=${STICKER_SIZE}:${STICKER_SIZE}:(ow-iw)/2:(oh-ih)/2:color=0x00000000`,
    '-c:v', 'libwebp_anim',
    '-lossless', '0',
    '-q:v', String(VIDEO_WEBP_QUALITY),
    '-loop', '0',
    '-an',
    '-f', 'webp'
];

export const videoToWebp = (video, options) => runFfmpeg(
    video,
    options,
    VIDEO_TO_WEBP,
    'ffmpeg produced an empty animated sticker'
);

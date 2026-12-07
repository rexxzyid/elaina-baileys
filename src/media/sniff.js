/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const AUDIO_MIMETYPES = new Set(['audio/ogg; codecs=opus', 'audio/mp4', 'audio/m4a', 'audio/x-m4a']);
export const STICKER_MIMETYPES = new Set(['image/webp', 'application/was']);

export const isWebp = buffer => buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP';

export const isIsoBmff = buffer => buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';

export const isOggOpus = buffer => buffer.length >= 4
    && buffer.toString('ascii', 0, 4) === 'OggS'
    && buffer.includes(Buffer.from('OpusHead'));

export const isAnimatedWebp = buffer => {
    let offset = 12;
    while (offset + 8 <= buffer.length) {
        const chunk = buffer.toString('ascii', offset, offset + 4);
        const size = buffer.readUInt32LE(offset + 4);
        if (chunk === 'ANIM' || chunk === 'ANMF') {
            return true;
        }
        if (chunk === 'VP8X' && offset + 8 < buffer.length && (buffer[offset + 8] & 0x02)) {
            return true;
        }
        offset += 8 + size + (size % 2);
    }
    return false;
};

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { PassThrough } from 'stream';
import { Boom } from '@hapi/boom';
import { mediaInput } from '../input.js';
import { getStream } from '../wa-media.js';
import { loadFfmpeg } from '../optional.js';

export const runFfmpeg = async (media, options, outputOptions, errorMessage) => {
    const ffmpeg = await loadFfmpeg();
    const { stream } = await getStream(mediaInput(media), options.options);
    const output = new PassThrough();
    const chunks = [];
    output.on('data', chunk => chunks.push(chunk));
    await new Promise((resolve, reject) => {
        output.on('end', resolve);
        output.on('error', reject);
        ffmpeg(stream)
            .outputOptions(outputOptions)
            .on('error', reject)
            .pipe(output, { end: true });
    });
    const buffer = Buffer.concat(chunks);
    if (!buffer.length) {
        throw new Boom(errorMessage, { statusCode: 400 });
    }
    return buffer;
};

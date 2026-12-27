/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { PassThrough } from 'stream';
import { Boom } from '@hapi/boom';
import { mediaInput } from '../input.js';
import { getStream } from '../wa-media.js';
import { loadFfmpeg } from '../optional.js';
import { MAX_TRANSCODE_OUTPUT_BYTES } from '../constants.js';

export const runFfmpeg = async (media, options, outputOptions, errorMessage, maxOutputBytes = MAX_TRANSCODE_OUTPUT_BYTES) => {
    const ffmpeg = await loadFfmpeg();
    const { stream } = await getStream(mediaInput(media), options?.options);
    const output = new PassThrough();
    const chunks = [];
    let total = 0;
    let command;
    let failed = false;
    const cleanup = () => {
        output.destroy();
        stream.destroy?.();
    };
    try {
        await new Promise((resolve, reject) => {
            const fail = error => {
                if (failed) {
                    return;
                }
                failed = true;
                try {
                    command?.kill?.('SIGKILL');
                }
                catch { }
                cleanup();
                reject(error);
            };
            stream.on('error', fail);
            output.on('data', chunk => {
                if (failed) {
                    return;
                }
                total += chunk.length;
                if (maxOutputBytes > 0 && total > maxOutputBytes) {
                    fail(new Boom(`${errorMessage} (output exceeds ${maxOutputBytes} bytes)`, { statusCode: 413 }));
                    return;
                }
                chunks.push(chunk);
            });
            output.on('end', resolve);
            output.on('error', fail);
            command = ffmpeg(stream)
                .outputOptions(outputOptions)
                .on('error', fail);
            command.pipe(output, { end: true });
        });
        const buffer = Buffer.concat(chunks);
        if (!buffer.length) {
            throw new Boom(errorMessage, { statusCode: 400 });
        }
        return buffer;
    }
    finally {
        cleanup();
    }
};

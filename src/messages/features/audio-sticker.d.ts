/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export type AudioStickerMedia = string | URL | Buffer | Uint8Array | import('stream').Readable;
export type AudioStickerMessage = import('../../../WAProto/index.js').proto.IMessage | {
    message?: import('../../../WAProto/index.js').proto.IMessage;
};
export type AudioStickerSource = AudioStickerMedia | AudioStickerMessage;
export type AudioStickerOptions = Record<string, unknown>;
export type AudioStickerStickerOptions = Record<string, unknown> & {
    mimetype?: string;
    width?: number;
    height?: number;
};
export type AudioStickerVisual = {
    sticker: AudioStickerSource;
    image?: never;
    video?: never;
} | {
    image: AudioStickerSource;
    sticker?: never;
    video?: never;
} | {
    video: AudioStickerSource;
    sticker?: never;
    image?: never;
};
export type AudioStickerContent = AudioStickerVisual & {
    quoted?: AudioStickerSource;
    reply?: AudioStickerSource;
    audio?: AudioStickerSource;
    audioUrl?: AudioStickerSource;
    stickerOptions?: AudioStickerStickerOptions;
    audioOptions?: AudioStickerOptions;
};
export type AudioStickerPayload = {
    messageContextInfo: {
        messageSecret: Uint8Array;
    };
    audioStickerMessage: {
        message: {
            stickerMessage: import('../../../WAProto/index.js').proto.Message.IStickerMessage;
        };
    };
};
export declare function buildAudioStickerMessage(stickerMessage: import('../../../WAProto/index.js').proto.Message.IStickerMessage, audioMessage: import('../../../WAProto/index.js').proto.Message.IAudioMessage, options?: {
    messageSecret?: Uint8Array;
}): AudioStickerPayload;
export declare function prepareAudioStickerMessage(content: AudioStickerContent, options?: AudioStickerOptions): Promise<AudioStickerPayload>;

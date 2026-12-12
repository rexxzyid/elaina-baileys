/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export declare const AUDIO_MIMETYPES: Set<string>;
export declare const STICKER_MIMETYPES: Set<string>;
export declare function isWebp(buffer: Buffer | Uint8Array): boolean;
export declare function isIsoBmff(buffer: Buffer | Uint8Array): boolean;
export declare function isOggOpus(buffer: Buffer | Uint8Array): boolean;
export declare function isAnimatedWebp(buffer: Buffer | Uint8Array): boolean;
export declare function isAnimatedWebpFile(filePath: string): Promise<boolean>;

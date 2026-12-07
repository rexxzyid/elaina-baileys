/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export type MediaInput = string | URL | Buffer | Uint8Array | import('stream').Readable;
export declare function mediaInput<T>(value: T): T | {
    url: T;
};

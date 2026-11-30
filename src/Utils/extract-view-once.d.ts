/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export interface ExtracViewOnceMessageResult {
    mediaType: 'text' | 'image' | 'video' | 'audio';
    text?: string;
    buffer?: Buffer;
    mimetype?: string;
    caption?: string;
    sender?: string | null;
    chat?: string | null;
    cachedAt?: number;
}
export interface ExtracViewOnceMessageOptions {
    ttl?: number;
    download?: (node: any, mediaType: 'image' | 'video' | 'audio') => Promise<AsyncIterable<Uint8Array>>;
}
export declare class ExtracViewOnceMessageTYPE {
    constructor(options?: ExtracViewOnceMessageOptions);
    cacheIncoming(input: any): Promise<ExtracViewOnceMessageResult | null>;
    get(input: any): ExtracViewOnceMessageResult | null;
    extract(input: any): Promise<ExtracViewOnceMessageResult>;
    prune(): void;
    clear(): void;
}

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export interface ExtracViewOnceMessageResult {
    mediaType: 'text' | 'image' | 'video' | 'audio' | 'sticker' | 'document' | 'message';
    text?: string;
    buffer?: Buffer;
    mimetype?: string;
    caption?: string;
    sender?: string | null;
    chat?: string | null;
    cachedAt?: number;
    ptv?: boolean;
    ptt?: boolean;
    fileName?: string;
    source?: string;
    thumbnail?: boolean;
    messageType?: string;
    content?: any;
}
export interface ExtracViewOnceSnapshot {
    id: string | null;
    key: any;
    message: any;
    parsed: any;
    sender?: string | null;
    chat?: string | null;
    messageTimestamp: number;
    cachedAt: number;
}
export interface ExtracViewOnceStore {
    loadMessage?: (id: string, jid: string) => any | Promise<any>;
    loadMessageById?: (id: string) => any | Promise<any>;
}
export interface ExtracViewOnceMessageOptions {
    ttl?: number;
    stores?: ExtracViewOnceStore[];
    client?: any;
    logger?: any;
    download?: (node: any, mediaType: 'image' | 'video' | 'audio' | 'sticker' | 'document') => Promise<AsyncIterable<Uint8Array>>;
    mediaDownload?: (message: any, type: 'buffer', options: any, context: any) => Promise<Buffer>;
}
export declare class ExtracViewOnceMessageTYPE {
    constructor(options?: ExtracViewOnceMessageOptions);
    capture(input: any): ExtracViewOnceSnapshot | null;
    bind(client: any): () => void;
    unbind(client: any): void;
    cacheIncoming(input: any): Promise<ExtracViewOnceMessageResult | null>;
    get(input: any): ExtracViewOnceMessageResult | null;
    extract(input: any): Promise<ExtracViewOnceMessageResult>;
    prune(): void;
    clear(): void;
}

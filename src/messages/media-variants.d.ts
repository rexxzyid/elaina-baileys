import type { proto } from '../../WAProto/index.js';

export type MediaVariantQuality = 'original' | 'hd' | 'hevc' | 'motion' | 'sd';

export interface MediaVariant {
    message: proto.IWebMessageInfo;
    quality: MediaVariantQuality;
    kind: 'image' | 'video';
    associationType?: proto.MessageAssociation.AssociationType | null;
}

export interface MediaVariantGroup {
    parent?: proto.IWebMessageInfo;
    variants: MediaVariant[];
    best: MediaVariant | null;
}

export declare function getMediaVariants(messages: Iterable<proto.IWebMessageInfo> | Map<unknown, proto.IWebMessageInfo> | Record<string, proto.IWebMessageInfo> | null | undefined): MediaVariantGroup[];

export declare function getMediaVariant(message: proto.IWebMessageInfo, messages: Iterable<proto.IWebMessageInfo> | Map<unknown, proto.IWebMessageInfo> | Record<string, proto.IWebMessageInfo> | null | undefined, options?: { quality?: MediaVariantQuality | 'best' }): proto.IWebMessageInfo;

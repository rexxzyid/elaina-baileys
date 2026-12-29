/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { proto } from '../../WAProto/index.js';

export type InteractiveButton =
    | { type: 'quick_reply'; id: string; text: string }
    | { type: 'cta_url'; text: string; url: string; merchantUrl?: string }
    | { type: 'cta_call'; text: string; phoneNumber: string }
    | { type: 'cta_copy'; text: string; code: string }
    | { type: 'single_select'; title: string; sections: InteractiveSection[] }
    | { type: 'send_location'; text?: string }
    | { name: string; buttonParamsJson?: string; params?: Record<string, unknown> }
    | { type: string; text?: string; [key: string]: any };

export type InteractiveSection = {
    title: string;
    highlightLabel?: string;
    rows: Array<{ id?: string; rowId?: string; header?: string; title: string; description?: string }>;
};

export type InteractiveHeader = {
    title?: string;
    subtitle?: string;
    image?: unknown;
    video?: unknown;
    document?: unknown;
    location?: unknown;
    jpegThumbnail?: Uint8Array;
    mimetype?: string;
    fileName?: string;
};

export type LimitedTimeOfferContent = {
    text: string;
    url?: string;
    copyCode?: string;
    expirationTime?: number | Date;
};

export type NativeFlowContent = {
    buttons: InteractiveButton[];
    messageParamsJson?: string;
    messageVersion?: number;
    limitedTimeOffer?: LimitedTimeOfferContent;
    copyButtonFormat?: 'auto' | 'offer' | 'wrapped' | 'interactive';
};

export type InteractiveContent = {
    header?: InteractiveHeader | string;
    body?: string | { text?: string };
    footer?: string | { text?: string };
    nativeFlow?: NativeFlowContent;
    aiFlow?: NativeFlowContent;
    carousel?: {
        cards: Array<{
            header: InteractiveHeader;
            body?: string;
            footer?: string;
            buttons: InteractiveButton[];
        }>;
        cardType?: number;
        messageVersion?: number;
    };
};

export type ReplyButtonsContent = {
    header?: InteractiveHeader;
    body?: string;
    footer?: string;
    buttons: Array<{ id: string; text: string }>;
};

export type TemplateContent = {
    header?: InteractiveHeader;
    body?: string;
    footer?: string;
    templateId?: string;
    buttons: Array<
        | { type: 'quick_reply'; id: string; text: string }
        | { type: 'url'; url: string; text: string }
        | { type: 'call'; phoneNumber: string; text: string }
        | { index?: number; [key: string]: unknown }
    >;
};

export type ListContent = {
    title?: string;
    body?: string;
    buttonText?: string;
    footer?: string;
    sections: InteractiveSection[];
};

export type NativeFlowResponseContent = {
    name: string;
    body?: string;
    params?: Record<string, unknown>;
    paramsJson?: string;
    version?: number;
};

export type InteractiveResponse =
    | { type: 'buttons'; id: string; text: string; quotedId?: string; quotedParticipant?: string }
    | {
          type: 'template';
          id: string;
          text: string;
          index: number;
          carouselCardIndex?: number;
          quotedId?: string;
          quotedParticipant?: string;
      }
    | { type: 'list'; id: string; title: string; description?: string; quotedId?: string; quotedParticipant?: string }
    | {
          type: 'native_flow';
          name: string;
          version?: number;
          paramsJson?: string;
          params?: unknown;
          id?: string;
          text: string;
          quotedId?: string;
          quotedParticipant?: string;
      };

export declare const buildNativeFlowButton: (button: InteractiveButton) => { name: string; buttonParamsJson: string };
export declare const buildInteractiveMessage: (
    options: InteractiveContent,
    prepareMedia: (media: unknown) => Promise<Record<string, unknown>>,
    logger?: { warn?: (obj: unknown, message: string) => void }
) => Promise<proto.Message.IInteractiveMessage>;
export declare const buildInteractiveContent: (
    options: InteractiveContent,
    prepareMedia: (media: unknown) => Promise<Record<string, unknown>>,
    logger?: { warn?: (...args: any[]) => void }
) => Promise<Record<string, unknown>>;
export declare const patchInteractiveMessageForDevice: (message: any, recipientJid: string) => any;
export declare const buildButtonsMessage: (
    options: ReplyButtonsContent,
    prepareMedia: (media: unknown) => Promise<Record<string, unknown>>
) => Promise<proto.Message.IButtonsMessage>;
export declare const buildTemplateMessage: (
    options: TemplateContent,
    prepareMedia: (media: unknown) => Promise<Record<string, unknown>>
) => Promise<{ hydratedTemplate: unknown; hydratedFourRowTemplate: unknown; templateId?: string }>;
export declare const buildListMessage: (options: ListContent) => proto.Message.IListMessage;
export declare const buildReplyButtons: (buttons: ReplyButtonsContent['buttons']) => unknown[];
export declare const buildTemplateButtons: (buttons: TemplateContent['buttons']) => unknown[];
export declare const buildListSections: (sections: InteractiveSection[]) => unknown[];
export declare const buildNativeFlowResponse: (options: NativeFlowResponseContent) => proto.Message.IInteractiveResponseMessage;
export declare const getNativeFlowName: (content: unknown) => string | undefined;
export type NativeFlowMetadataOptions = {
    well_version?: string | number;
    flow_message_version?: string | number;
};
export type NativeFlowNodeOptions = {
    nativeFlowName?: string;
    nativeFlowMetadata?: NativeFlowMetadataOptions;
    logger?: { warn?: (context: unknown, message?: string) => void };
};
export declare const getNativeFlowEnvelope: (content: unknown, options?: NativeFlowNodeOptions) => {
    name: string | undefined;
    version: string;
    ctaCopy: boolean;
    metadata: Record<string, string>;
};
export declare const getNativeFlowNode: (envelope: {
    name: string | undefined;
    version: string;
    ctaCopy: boolean;
    metadata?: Record<string, string>;
}) => { tag: string; attrs: Record<string, string>; content?: unknown[] };
export declare const unwrapMessageContent: (content: any) => any;
export declare const getBizNodeForMessage: (message: unknown, options?: NativeFlowNodeOptions) => { tag: string; attrs: Record<string, string>; content?: unknown[] } | undefined;
export declare const getInteractiveResponse: (message: unknown) => InteractiveResponse | undefined;

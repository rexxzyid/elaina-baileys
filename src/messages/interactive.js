/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { WEB_SUPPORTED_INTERACTIVE_FLOWS, getNativeFlowNameByButtonName, nativeFlowButton } from './native-flow.js';
import { jidDecode } from '../WABinary/jid-utils.js';

const MIXED_NATIVE_FLOW = 'mixed';
const CTA_COPY_NATIVE_FLOW = 'cta_copy';
const MAX_QUICK_REPLY_BUTTONS = 10;
const MAX_CTA_BUTTONS = 3;

export const buildNativeFlowButton = button => {
    if (!('type' in button)) {
        const { name, buttonParamsJson, params, ...rest } = button;
        return {
            name,
            buttonParamsJson: buttonParamsJson ?? JSON.stringify(params ?? rest)
        };
    }
    switch (button.type) {
        case 'quick_reply':
            return { name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: button.text, id: button.id }) };
        case 'cta_url':
            return {
                name: 'cta_url',
                buttonParamsJson: JSON.stringify({
                    display_text: button.text,
                    url: button.url,
                    ...(button.merchantUrl ? { merchant_url: button.merchantUrl } : {})
                })
            };
        case 'cta_call':
            return {
                name: 'cta_call',
                buttonParamsJson: JSON.stringify({ display_text: button.text, phone_number: button.phoneNumber })
            };
        case 'cta_copy':
            return {
                name: 'cta_copy',
                buttonParamsJson: JSON.stringify({ display_text: button.text, copy_code: button.code })
            };
        case 'single_select':
            if (!button.sections.some(section => section.rows.length)) {
                throw new Boom('single_select needs at least one row', { statusCode: 400 });
            }
            return {
                name: 'single_select',
                buttonParamsJson: JSON.stringify({
                    title: button.title,
                    sections: button.sections.map(section => ({
                        title: section.title,
                        ...(section.highlightLabel ? { highlight_label: section.highlightLabel } : {}),
                        rows: section.rows.map(row => ({
                            header: row.header ?? '',
                            title: row.title,
                            description: row.description ?? '',
                            id: row.id
                        }))
                    }))
                })
            };
        case 'send_location':
            return {
                name: 'send_location',
                buttonParamsJson: JSON.stringify(button.text ? { display_text: button.text } : {})
            };
    }
    if (getNativeFlowNameByButtonName(button.type)) {
        const { type, ...params } = button;
        return nativeFlowButton(type, params);
    }
};

const checkNativeFlowButtonGrouping = (buttons, logger) => {
    const first = buttons[0];
    if (!first) {
        return;
    }
    const firstIsQuickReply = first.name === 'quick_reply';
    const max = firstIsQuickReply ? MAX_QUICK_REPLY_BUTTONS : MAX_CTA_BUTTONS;
    const mixed = buttons.some(b => (b.name === 'quick_reply') !== firstIsQuickReply);
    if (mixed || buttons.length > max) {
        logger?.warn({ count: buttons.length, max, mixed }, 'native flow buttons break WhatsApp grouping rules; recipients may not see this message');
    }
};

const buildInteractiveHeader = async (header = {}, prepareMedia) => {
    const media = [header.image, header.video, header.document, header.location].filter(m => m !== undefined);
    if (media.length > 1) {
        throw new Boom('An interactive header can carry only one of image, video, document or location', {
            statusCode: 400
        });
    }
    const result = {
        title: header.title,
        subtitle: header.subtitle,
        hasMediaAttachment: media.length === 1
    };
    if (header.image) {
        result.imageMessage = (await prepareMedia({ image: header.image })).imageMessage;
    }
    else if (header.video) {
        result.videoMessage = (await prepareMedia({ video: header.video })).videoMessage;
    }
    else if (header.document) {
        if (!header.mimetype) {
            throw new Boom('A document header needs a mimetype', { statusCode: 400 });
        }
        result.documentMessage = (await prepareMedia({
            document: header.document,
            mimetype: header.mimetype,
            fileName: header.fileName
        })).documentMessage;
    }
    else if (header.location) {
        result.locationMessage = header.location;
    }
    else if (header.jpegThumbnail) {
        result.jpegThumbnail = header.jpegThumbnail;
    }
    return result;
};

const mergeLimitedTimeOfferParams = (offer, existingParamsJson) => {
    if (!offer) {
        return existingParamsJson;
    }
    let baseParams = {};
    if (existingParamsJson) {
        try {
            const parsed = JSON.parse(existingParamsJson);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                baseParams = parsed;
            }
        }
        catch {
            baseParams = {};
        }
    }
    const expirationTime = offer.expirationTime instanceof Date ? offer.expirationTime.getTime() : offer.expirationTime;
    return JSON.stringify({
        ...baseParams,
        limited_time_offer: {
            text: offer.text,
            url: offer.url ?? '',
            ...(offer.copyCode !== undefined ? { copy_code: offer.copyCode } : {}),
            ...(expirationTime !== undefined ? { expiration_time: expirationTime } : {})
        }
    });
};

export const buildInteractiveMessage = async (options, prepareMedia, logger) => {
    const nativeFlow = options.nativeFlow ?? options.aiFlow;
    if (!!nativeFlow === !!options.carousel) {
        throw new Boom('Set exactly one of interactive.nativeFlow or interactive.carousel', { statusCode: 400 });
    }
    const message = {};
    const header = typeof options.header === 'string' ? { title: options.header } : options.header;
    const body = typeof options.body === 'string' ? options.body : options.body?.text;
    const footer = typeof options.footer === 'string' ? options.footer : options.footer?.text;
    if (header) {
        message.header = await buildInteractiveHeader(header, prepareMedia);
    }
    if (body !== undefined) {
        message.body = { text: body };
    }
    if (footer !== undefined) {
        message.footer = { text: footer };
    }
    if (nativeFlow) {
        const buttons = nativeFlow.buttons.map(buildNativeFlowButton);
        checkNativeFlowButtonGrouping(buttons, logger);
        message.nativeFlowMessage = {
            buttons,
            messageParamsJson: mergeLimitedTimeOfferParams(nativeFlow.limitedTimeOffer, nativeFlow.messageParamsJson),
            messageVersion: nativeFlow.messageVersion ?? 1
        };
    }
    else if (options.carousel) {
        const { cards } = options.carousel;
        if (!cards.length) {
            throw new Boom('A carousel needs at least one card', { statusCode: 400 });
        }
        message.carouselMessage = {
            cards: await Promise.all(cards.map(async card => {
                const header = await buildInteractiveHeader(card.header, prepareMedia);
                if (!header.imageMessage && !header.videoMessage) {
                    throw new Boom('Each carousel card needs an image or video header', { statusCode: 400 });
                }
                const buttons = card.buttons.map(buildNativeFlowButton);
                checkNativeFlowButtonGrouping(buttons, logger);
                return {
                    header,
                    body: card.body !== undefined ? { text: card.body } : undefined,
                    footer: card.footer !== undefined ? { text: card.footer } : undefined,
                    nativeFlowMessage: { buttons, messageVersion: 1 }
                };
            })),
            carouselCardType: options.carousel.cardType,
            messageVersion: options.carousel.messageVersion ?? 1
        };
    }
    return message;
};

const buildHeaderMedia = async (header, prepareMedia) => {
    const count = [header.image, header.video, header.document, header.location].filter(m => m !== undefined).length;
    if (count > 1) {
        throw new Boom('A header can carry only one of image, video, document or location', { statusCode: 400 });
    }
    if (header.image) {
        return { type: 'IMAGE', media: { imageMessage: (await prepareMedia({ image: header.image })).imageMessage } };
    }
    if (header.video) {
        return { type: 'VIDEO', media: { videoMessage: (await prepareMedia({ video: header.video })).videoMessage } };
    }
    if (header.document) {
        if (!header.mimetype) {
            throw new Boom('A document header needs a mimetype', { statusCode: 400 });
        }
        const { documentMessage } = await prepareMedia({
            document: header.document,
            mimetype: header.mimetype,
            fileName: header.fileName
        });
        return { type: 'DOCUMENT', media: { documentMessage } };
    }
    if (header.location) {
        return { type: 'LOCATION', media: { locationMessage: header.location } };
    }
    return undefined;
};

const replyButtonToNativeFlow = button => {
    if ('text' in button && 'id' in button) {
        return { type: 'quick_reply', id: button.id, text: button.text };
    }
    if (button.nativeFlowInfo?.name) {
        return { name: button.nativeFlowInfo.name, buttonParamsJson: button.nativeFlowInfo.paramsJson ?? '{}' };
    }
    return { type: 'quick_reply', id: button.buttonId ?? '', text: button.buttonText?.displayText ?? '' };
};

export const replyButtonsToInteractive = options => {
    if (!options.buttons.length) {
        throw new Boom('buttons must not be empty', { statusCode: 400 });
    }
    return {
        header: options.header,
        body: options.body,
        footer: options.footer,
        nativeFlow: { buttons: options.buttons.map(replyButtonToNativeFlow) }
    };
};

const BUTTONS_MESSAGE_RETIRED = 'buttonsMessage is no longer sent; use replyButtons or interactive (native flow) instead';
export const buildButtonsMessage = async () => {
    throw new Boom(BUTTONS_MESSAGE_RETIRED, { statusCode: 400 });
};
export const buildReplyButtons = () => {
    throw new Boom(BUTTONS_MESSAGE_RETIRED, { statusCode: 400 });
};
export const buildTemplateMessage = async (options, prepareMedia) => {
    const template = {
        hydratedContentText: options.body,
        hydratedFooterText: options.footer,
        hydratedButtons: buildTemplateButtons(options.buttons),
        templateId: options.templateId
    };
    const header = options.header && (await buildHeaderMedia(options.header, prepareMedia));
    if (header) {
        Object.assign(template, header.media);
    }
    else if (options.header?.title) {
        template.hydratedTitleText = options.header.title;
    }
    return { hydratedTemplate: template, hydratedFourRowTemplate: template, templateId: options.templateId };
};

export const buildListMessage = options => ({
    title: options.title,
    description: options.body,
    buttonText: options.buttonText,
    footerText: options.footer,
    listType: proto.Message.ListMessage.ListType.SINGLE_SELECT,
    sections: buildListSections(options.sections)
});

export const buildTemplateButtons = buttons => {
    if (!buttons.length) {
        throw new Boom('templateButtons must not be empty', { statusCode: 400 });
    }
    return buttons.map((button, index) => {
        if (!('type' in button)) {
            return { index, ...button };
        }
        switch (button.type) {
            case 'quick_reply':
                return { index, quickReplyButton: { displayText: button.text, id: button.id } };
            case 'url':
                return { index, urlButton: { displayText: button.text, url: button.url } };
            case 'call':
                return { index, callButton: { displayText: button.text, phoneNumber: button.phoneNumber } };
        }
    });
};

export const buildListSections = sections => {
    if (!sections.some(section => section.rows.length)) {
        throw new Boom('A list needs at least one row', { statusCode: 400 });
    }
    return sections.map(section => ({
        title: section.title,
        rows: section.rows.map(row => 'id' in row
            ? { rowId: row.id, title: row.title, description: row.description }
            : { rowId: row.rowId, title: row.title, description: row.description })
    }));
};

export const buildNativeFlowResponse = options => ({
    body: { text: options.body ?? '' },
    nativeFlowResponseMessage: {
        name: options.name,
        paramsJson: options.paramsJson ?? JSON.stringify(options.params ?? {}),
        version: options.version ?? 1
    }
});

const getNativeFlowNameForButtons = buttons => {
    if (!buttons?.length) {
        return MIXED_NATIVE_FLOW;
    }
    const first = buttons[0];
    const firstIsQuickReply = first?.name === 'quick_reply';
    const limit = firstIsQuickReply ? MAX_QUICK_REPLY_BUTTONS : MAX_CTA_BUTTONS;
    const breaksGrouping = buttons.length > limit || buttons.slice(1).some(button => {
        const mapped = getNativeFlowNameByButtonName(button?.name);
        const nameAllowed = mapped == null || WEB_SUPPORTED_INTERACTIVE_FLOWS.includes(mapped);
        return !nameAllowed || (button?.name === 'quick_reply') !== firstIsQuickReply;
    });
    if (breaksGrouping || firstIsQuickReply) {
        return MIXED_NATIVE_FLOW;
    }
    return getNativeFlowNameByButtonName(first?.name) ?? MIXED_NATIVE_FLOW;
};

const noCopyButtonPatch = new WeakSet();

const hasCopyButton = message => !!message?.nativeFlowMessage?.buttons?.some(button => button.name === CTA_COPY_NATIVE_FLOW);

const hasHeaderMedia = header => !!(header?.imageMessage || header?.videoMessage || header?.documentMessage || header?.locationMessage);

const parseCopyButtonParams = button => {
    try {
        const parsed = JSON.parse(button?.buttonParamsJson ?? '');
        if (typeof parsed?.copy_code !== 'string' || !parsed.copy_code) {
            return undefined;
        }
        return {
            displayText: typeof parsed.display_text === 'string' ? parsed.display_text : undefined,
            copyCode: parsed.copy_code
        };
    }
    catch {
        return undefined;
    }
};

const toCopyOfferMessage = message => {
    const buttons = message.nativeFlowMessage?.buttons ?? [];
    if (hasHeaderMedia(message.header) || message.nativeFlowMessage?.messageParamsJson) {
        return undefined;
    }
    const copyIndex = buttons.findIndex(button => button.name === CTA_COPY_NATIVE_FLOW);
    if (copyIndex < 0) {
        return undefined;
    }
    const parsed = parseCopyButtonParams(buttons[copyIndex]);
    if (!parsed) {
        return undefined;
    }
    return {
        ...message,
        ...(message.header ? { header: { ...message.header, title: undefined } } : {}),
        nativeFlowMessage: {
            ...message.nativeFlowMessage,
            buttons: buttons.filter((_, index) => index !== copyIndex),
            messageParamsJson: JSON.stringify({
                limited_time_offer: {
                    text: message.header?.title || parsed.displayText || 'Copy code',
                    url: '',
                    copy_code: parsed.copyCode
                }
            })
        }
    };
};

const escapeRegExp = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const containsWholeValue = (text, value, extraChars) => new RegExp(`(?<![A-Za-z0-9_${extraChars}])${escapeRegExp(value)}(?![A-Za-z0-9_${extraChars}])`).test(text);

const withoutOfferCard = (message, buttons, paramsJson, bodyText) => {
    let remainingParams;
    try {
        const parsed = JSON.parse(paramsJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            const { limited_time_offer, ...rest } = parsed;
            remainingParams = Object.keys(rest).length ? JSON.stringify(rest) : undefined;
        }
    }
    catch {
        remainingParams = undefined;
    }
    const nativeFlowMessage = { ...message.nativeFlowMessage, buttons };
    if (remainingParams !== undefined) {
        nativeFlowMessage.messageParamsJson = remainingParams;
    }
    else {
        delete nativeFlowMessage.messageParamsJson;
    }
    return {
        ...message,
        ...(bodyText !== undefined ? { body: { ...message.body, text: bodyText } } : {}),
        nativeFlowMessage
    };
};

const toLinkedDeviceOfferMessage = message => {
    const paramsJson = message.nativeFlowMessage?.messageParamsJson;
    if (!paramsJson) {
        return undefined;
    }
    let offer;
    try {
        const parsed = JSON.parse(paramsJson);
        if (parsed?.limited_time_offer && typeof parsed.limited_time_offer === 'object') {
            offer = parsed.limited_time_offer;
        }
    }
    catch {
        return undefined;
    }
    if (!offer) {
        return undefined;
    }
    const buttons = message.nativeFlowMessage?.buttons ?? [];
    const canAddButton = buttons.length < MAX_CTA_BUTTONS && !buttons.some(button => button.name === 'quick_reply');
    const displayText = typeof offer.text === 'string' && offer.text ? offer.text : 'Copy code';
    const copyCode = typeof offer.copy_code === 'string' && offer.copy_code ? offer.copy_code : undefined;
    const offerUrl = typeof offer.url === 'string' && offer.url ? offer.url : undefined;
    if (copyCode) {
        const sameCopy = buttons.some(button => parseCopyButtonParams(button)?.copyCode === copyCode);
        if (sameCopy) {
            return withoutOfferCard(message, buttons, paramsJson);
        }
        const label = displayText.includes(copyCode) ? displayText : `${displayText}: ${copyCode}`;
        if (canAddButton) {
            return withoutOfferCard(message, [...buttons, {
                name: CTA_COPY_NATIVE_FLOW,
                buttonParamsJson: JSON.stringify({ display_text: label, copy_code: copyCode })
            }], paramsJson);
        }
        const body = message.body?.text ?? '';
        const nextBody = containsWholeValue(body, copyCode, '-') ? undefined : body ? `${body}\n\n${label}` : label;
        if (buttons.some(button => button.name === CTA_COPY_NATIVE_FLOW)) {
            return withoutOfferCard(message, buttons, paramsJson, nextBody);
        }
        return nextBody === undefined ? undefined : { ...message, body: { ...message.body, text: nextBody } };
    }
    if (offerUrl) {
        const sameUrl = buttons.some(button => {
            if (button.name !== 'cta_url') {
                return false;
            }
            try {
                return JSON.parse(button.buttonParamsJson ?? '')?.url === offerUrl;
            }
            catch {
                return false;
            }
        });
        if (sameUrl) {
            return undefined;
        }
        if (canAddButton) {
            return {
                ...message,
                nativeFlowMessage: {
                    ...message.nativeFlowMessage,
                    buttons: [...buttons, {
                        name: 'cta_url',
                        buttonParamsJson: JSON.stringify({ display_text: displayText, url: offerUrl, merchant_url: offerUrl })
                    }]
                }
            };
        }
        const body = message.body?.text ?? '';
        if (containsWholeValue(body, offerUrl, '/:.?#&=%~+-')) {
            return undefined;
        }
        const line = `${displayText}: ${offerUrl}`;
        return { ...message, body: { ...message.body, text: body ? `${body}\n\n${line}` : line } };
    }
    return undefined;
};

export const patchInteractiveMessageForDevice = (message, recipientJid) => {
    if (message.deviceSentMessage?.message) {
        const patchedInner = patchInteractiveMessageForDevice(message.deviceSentMessage.message, recipientJid);
        return patchedInner === message.deviceSentMessage.message
            ? message
            : { ...message, deviceSentMessage: { ...message.deviceSentMessage, message: patchedInner } };
    }
    const interactive = message.interactiveMessage;
    if (!interactive || noCopyButtonPatch.has(interactive)) {
        return message;
    }
    if ((jidDecode(recipientJid)?.device ?? 0) > 0) {
        const forLinked = toLinkedDeviceOfferMessage(interactive);
        return forLinked ? { ...message, interactiveMessage: forLinked } : message;
    }
    if (!hasCopyButton(interactive)) {
        return message;
    }
    const asOffer = toCopyOfferMessage(interactive);
    if (asOffer) {
        return { ...message, interactiveMessage: asOffer };
    }
    const { messageContextInfo, ...inner } = message;
    return {
        documentWithCaptionMessage: { message: inner },
        ...(messageContextInfo ? { messageContextInfo } : {})
    };
};

export const buildInteractiveContent = async (options, prepareMedia, logger) => {
    const interactiveMessage = await buildInteractiveMessage(options, prepareMedia, logger);
    const nativeFlow = options.nativeFlow ?? options.aiFlow;
    const format = nativeFlow?.copyButtonFormat ?? 'auto';
    if (nativeFlow && hasCopyButton(interactiveMessage)) {
        if (format === 'interactive') {
            noCopyButtonPatch.add(interactiveMessage);
            return { interactiveMessage };
        }
        if (format === 'offer') {
            const asOffer = toCopyOfferMessage(interactiveMessage);
            if (asOffer) {
                noCopyButtonPatch.add(asOffer);
                return { interactiveMessage: asOffer };
            }
            logger?.warn('copyButtonFormat "offer" applies only to a text-only cta_copy message without custom messageParamsJson');
            noCopyButtonPatch.add(interactiveMessage);
            return { interactiveMessage };
        }
        if (format === 'wrapped') {
            if (!hasHeaderMedia(interactiveMessage.header)) {
                logger?.warn('a wrapped text-only cta_copy message is hidden on consumer Android in 1:1 chats from non-enterprise accounts; add header media or use copyButtonFormat "auto" / "offer"');
            }
            return { documentWithCaptionMessage: { message: { interactiveMessage } } };
        }
    }
    return { interactiveMessage };
};

export const getNativeFlowName = content => {
    const interactive = unwrapMessageContent(content)?.interactiveMessage;
    if (!interactive || interactive.shopStorefrontMessage) {
        return undefined;
    }
    const buttons = interactive.nativeFlowMessage?.buttons;
    return buttons?.length ? getNativeFlowNameForButtons(buttons) : MIXED_NATIVE_FLOW;
};

const WRAPPER_KEYS = [
    'ephemeralMessage',
    'viewOnceMessage',
    'viewOnceMessageV2',
    'viewOnceMessageV2Extension',
    'documentWithCaptionMessage',
    'deviceSentMessage',
    'botForwardedMessage',
    'albumMessage',
    'associatedChildMessage',
    'futureProofMessage',
    'editedMessage',
    'acp2SettingMessage',
    'audioStickerMessage',
    'audioStickerPackMessage',
    'botGroupParticipantMessage',
    'botInvokeMessage',
    'botPlatformRegistrationSuccessMessage',
    'botTaskMessage',
    'eventCoverImage',
    'groupMentionedMessage',
    'groupStatusMentionMessage',
    'groupStatusMessage',
    'groupStatusMessageV2',
    'limitSharingMessage',
    'lottieStickerMessage',
    'newsletterAdminProfileMessage',
    'newsletterAdminProfileMessageV2',
    'newsletterAdminProfileStatusMessage',
    'newsletterScheduledMessage',
    'pollCreationMessageV4',
    'pollCreationOptionImageMessage',
    'questionMessage',
    'questionReplyMessage',
    'spoilerMessage',
    'statusAddYours',
    'statusMentionMessage'
];

export const unwrapMessageContent = content => {
    for (let i = 0; i < 5 && content; i++) {
        let inner;
        for (const key of WRAPPER_KEYS) {
            const wrapper = content[key];
            if (wrapper?.message) {
                inner = wrapper.message;
                break;
            }
        }
        if (!inner) {
            break;
        }
        content = inner;
    }
    return content;
};

const NATIVE_FLOW_METADATA_KEYS = ['well_version', 'flow_message_version'];

const readNativeFlowParams = flowMessage => {
    const raw = flowMessage?.messageParamsJson;
    if (!raw) {
        return {};
    }
    try {
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : {};
    }
    catch {
        return {};
    }
};

const normalizeNativeFlowMetadataValue = (key, value, logger) => {
    if (value === undefined || value === null) {
        return undefined;
    }
    const text = `${value}`;
    if (!text) {
        return undefined;
    }
    if (!/^\d+$/.test(text)) {
        logger?.warn({ key, value }, 'dropping non numeric native flow metadata');
        return undefined;
    }
    return text;
};

const getNativeFlowMetadata = (flowMessage, options) => {
    const logger = options?.logger;
    const overrides = options?.nativeFlowMetadata ?? {};
    const params = readNativeFlowParams(flowMessage);
    const metadata = {};
    for (const key of NATIVE_FLOW_METADATA_KEYS) {
        let value;
        if (overrides[key] !== undefined && overrides[key] !== null) {
            value = normalizeNativeFlowMetadataValue(key, overrides[key], logger);
        }
        if (value === undefined) {
            value = normalizeNativeFlowMetadataValue(key, params[key], logger);
        }
        if (value === undefined) {
            continue;
        }
        metadata[key] = value;
    }
    return metadata;
};

const NAMED_NATIVE_FLOWS = new Set(['form_message']);

export const getNativeFlowEnvelope = (content, options) => {
    const flowMessage = unwrapMessageContent(content)?.interactiveMessage?.nativeFlowMessage;
    const override = options?.nativeFlowName;
    const isCtaCopy = flowMessage?.buttons?.[0]?.name === CTA_COPY_NATIVE_FLOW;
    const buttonName = flowMessage?.buttons?.[0]?.name;
    const name = override ?? (NAMED_NATIVE_FLOWS.has(buttonName) ? buttonName : MIXED_NATIVE_FLOW);
    const metadata = getNativeFlowMetadata(flowMessage, options);
    if (name === MIXED_NATIVE_FLOW) {
        return { name, version: '9', ctaCopy: isCtaCopy, metadata };
    }
    return {
        name,
        version: metadata.flow_message_version ?? (name === 'form_message' ? undefined : isCtaCopy ? String(flowMessage.messageVersion ?? 1) : '2'),
        ctaCopy: isCtaCopy,
        metadata
    };
};

export const getNativeFlowNode = envelope => {
    const attrs = envelope.version === undefined
        ? { name: envelope.name }
        : envelope.ctaCopy && envelope.name !== MIXED_NATIVE_FLOW
            ? { name: envelope.name, v: envelope.version }
            : { v: envelope.version, name: envelope.name };
    const metadata = envelope.metadata ?? {};
    if (!Object.keys(metadata).length) {
        return { tag: 'native_flow', attrs };
    }
    return {
        tag: 'native_flow',
        attrs: { ...attrs, ...metadata },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    };
};

export const getBizNodeForMessage = (message, options) => {
    const content = unwrapMessageContent(message);
    if (!content) {
        return undefined;
    }
    if (content.listMessage) {
        const type = content.listMessage.listType === proto.Message.ListMessage.ListType.PRODUCT_LIST
            ? 'product_list'
            : 'single_select';
        return { tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type, v: '2' } }] };
    }
    if (!getNativeFlowName(content)) {
        return undefined;
    }
    const envelope = getNativeFlowEnvelope(content, options);
    return {
        tag: 'biz',
        attrs: {},
        content: [
            {
                tag: 'interactive',
                attrs: { type: 'native_flow', v: '1' },
                content: [getNativeFlowNode(envelope)]
            }
        ]
    };
};

const isWebMessageInfo = value => 'key' in value || 'message' in value;

export const getInteractiveResponse = message => {
    if (!message) {
        return undefined;
    }
    const content = unwrapMessageContent(isWebMessageInfo(message) ? message.message : message);
    if (!content) {
        return undefined;
    }
    const quoted = contextInfo => ({
        quotedId: contextInfo?.stanzaId ?? undefined,
        quotedParticipant: contextInfo?.participant ?? undefined
    });
    if (content.buttonsResponseMessage) {
        const res = content.buttonsResponseMessage;
        return {
            type: 'buttons',
            id: res.selectedButtonId ?? '',
            text: res.selectedDisplayText ?? '',
            ...quoted(res.contextInfo)
        };
    }
    if (content.templateButtonReplyMessage) {
        const res = content.templateButtonReplyMessage;
        return {
            type: 'template',
            id: res.selectedId ?? '',
            text: res.selectedDisplayText ?? '',
            index: res.selectedIndex ?? 0,
            carouselCardIndex: res.selectedCarouselCardIndex ?? undefined,
            ...quoted(res.contextInfo)
        };
    }
    if (content.listResponseMessage) {
        const res = content.listResponseMessage;
        return {
            type: 'list',
            id: res.singleSelectReply?.selectedRowId ?? '',
            title: res.title ?? '',
            description: res.description ?? undefined,
            ...quoted(res.contextInfo)
        };
    }
    if (content.interactiveResponseMessage) {
        const res = content.interactiveResponseMessage;
        const flow = res.nativeFlowResponseMessage;
        let params;
        try {
            params = flow?.paramsJson ? JSON.parse(flow.paramsJson) : undefined;
        }
        catch {
            params = undefined;
        }
        const id = params && typeof params === 'object' && typeof params.id === 'string'
            ? params.id
            : undefined;
        return {
            type: 'native_flow',
            name: flow?.name ?? '',
            version: flow?.version ?? undefined,
            paramsJson: flow?.paramsJson ?? undefined,
            params,
            id,
            text: res.body?.text ?? '',
            ...quoted(res.contextInfo)
        };
    }
    return undefined;
};

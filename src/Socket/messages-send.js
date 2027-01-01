/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { TTLCache } from '../internal/ttl-cache.js';
import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { proto } from '../../WAProto/index.js';
import { BIZ_BOT_SUPPORT_PAYLOAD, DEFAULT_CACHE_TTLS, MAX_OUTBOUND_RESEND_ENTRIES, MEMBER_LABEL_MAX_LENGTH, WA_DEFAULT_EPHEMERAL } from '../Defaults/index.js';
import { aggregateMessageKeysNotFromMe, assertMediaContent, assertMeId, bindWaitForEvent, decryptMediaRetryData, DEF_MEDIA_HOST, delay, encodeNewsletterMessage, encodeSignedDeviceIdentity, encodeWAMessage, encryptMediaRetryRequest, extractDeviceJids, extractMessageContent, generateMessageIDV2, generateParticipantHashV2, generateWAMessage, generateWAMessageFromContent, getPollOptionHash, getStatusCodeForMediaRetry, getUrlFromDirectPath, getWAUploadToServer, hasValidAlbumMedia, MessageRetryManager, normalizeMessageContent, parseAndInjectE2ESessions, prepareWAMessageMedia, shouldIncludeBizBinaryNode, unixTimestampSeconds } from '../public-api.js';
import { AssociationType } from '../Types/index.js';
import { makeStatusMentionMessage } from '../messages/modern.js';
import { commitSenderKeyDelivery, pickSenderKeyRecipients, senderKeyResetSummary } from '../Signal/sender-key-memory.js';
import { describeUnusableGroupMetadata, isUsableGroupMetadata } from '../groups/cache.js';
import { getUrlInfo } from '../messages/link-preview.js';
import { makeKeyedMutex, makeMutex } from '../internal/mutex.js';
import { getMessageReportingToken, shouldIncludeReportingToken } from '../telemetry/reporting.js';
import { buildMergedTcTokenIndexWrite, isTcTokenExpired, resolveIssuanceJid, resolveTcTokenJid, shouldSendNewTcToken, storeTcTokensFromIqResult } from '../protocol/tc-token.js';
import { areJidsSameUser, getBinaryNodeChild, getBinaryNodeChildren, getBizBinaryNode, isHostedLidUser, isHostedPnUser, isJidBot, isJidGroup, isJidMetaAI, isJidNewsletter, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser, PSA_WID, S_WHATSAPP_NET } from '../WABinary/index.js';
import { prepareAudioStickerMessage } from '../messages/features/audio-sticker.js';
import { getChatThemeExamples, isChatThemeExample, prepareChatThemeMessages } from '../chat/theme.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { makeNewsletterSocket } from './newsletter.js';
import { patchInteractiveMessageForDevice } from '../messages/interactive.js';
export const buildMemberLabelMessage = (jid, memberLabel, options = {}) => {
    if (!isJidGroup(jid)) {
        throw new Boom('a member label belongs to a group, so jid must be a group jid', { statusCode: 400, data: { jid } });
    }
    const label = memberLabel === undefined || memberLabel === null ? '' : String(memberLabel).slice(0, MEMBER_LABEL_MAX_LENGTH);
    const showAdminBadge = typeof options.showAdminBadge === 'boolean' ? options.showAdminBadge : undefined;
    const memberLabelPayload = {
        label,
        labelTimestamp: unixTimestampSeconds()
    };
    if (showAdminBadge !== undefined) {
        memberLabelPayload.showAdminBadge = showAdminBadge;
    }
    return {
        label,
        showAdminBadge,
        content: {
            protocolMessage: {
                type: proto.Message.ProtocolMessage.Type.GROUP_MEMBER_LABEL_CHANGE,
                memberLabel: memberLabelPayload
            }
        },
        node: {
            tag: 'meta',
            attrs: {
                tag_reason: label ? 'user_update' : 'user_delete',
                appdata: 'member_tag'
            },
            content: undefined
        }
    };
};
export const makeMessagesSocket = (config) => {
    const { logger, linkPreviewImageThumbnailWidth, generateHighQualityLinkPreview, options: httpRequestOptions, patchMessageBeforeSending, cachedGroupMetadata, enableRecentMessageCache, maxMsgRetryCount } = config;
    const sock = makeNewsletterSocket(config);
    const { ev, authState, messageMutex, signalRepository, upsertMessage, query, fetchPrivacySettings, sendNode, groupMetadata, groupToggleEphemeral, registerSocketEndHandler } = sock;
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);

    const inFlightTcTokenIssuance = new Set();
    const userDevicesCache = config.userDevicesCache ||
        new TTLCache({ stdTTL: DEFAULT_CACHE_TTLS.USER_DEVICES });

    const devicesMutex = makeMutex();

    const outboundResendCache = config.outboundResendCache ||
        new TTLCache({ stdTTL: DEFAULT_CACHE_TTLS.OUTBOUND_RESEND, maxKeys: MAX_OUTBOUND_RESEND_ENTRIES });
    const rememberOutboundMessage = (messageId, jid, message) => {
        if (!messageId || !message) {
            return;
        }
        try {
            outboundResendCache.set(messageId, { jid, message });
        }
        catch {

        }
    };

    const messageRetryManager = enableRecentMessageCache ? new MessageRetryManager(logger, maxMsgRetryCount) : null;

    const encryptionMutex = makeKeyedMutex();

    const mediaConnMutex = makeKeyedMutex();
    let mediaConn;

    let mediaHost = DEF_MEDIA_HOST;
    const safeAwaitMediaConn = async () => {
        if (!mediaConn) {
            return undefined;
        }
        try {
            return await mediaConn;
        }
        catch (err) {
            logger.warn({ err }, 'previous media_conn fetch failed, will retry');
            mediaConn = undefined;
            return undefined;
        }
    };
    const refreshMediaConn = async (forceGet = false) => {
        return mediaConnMutex.mutex('media-conn', async () => {
            const media = await safeAwaitMediaConn();
            if (!media || forceGet || new Date().getTime() - media.fetchDate.getTime() > media.ttl * 1000) {
                mediaConn = (async () => {
                    const result = await query({
                        tag: 'iq',
                        attrs: {
                            type: 'set',
                            xmlns: 'w:m',
                            to: S_WHATSAPP_NET
                        },
                        content: [{ tag: 'media_conn', attrs: {} }]
                    });
                    const mediaConnNode = getBinaryNodeChild(result, 'media_conn');

                    const node = {
                        hosts: getBinaryNodeChildren(mediaConnNode, 'host').map(({ attrs }) => ({
                            hostname: attrs.hostname,
                            maxContentLengthBytes: +attrs.maxContentLengthBytes
                        })),
                        auth: mediaConnNode.attrs.auth,
                        ttl: +mediaConnNode.attrs.ttl,
                        fetchDate: new Date()
                    };
                    logger.debug('fetched media conn');
                    if (node.hosts[0]) {
                        mediaHost = node.hosts[0].hostname;
                    }
                    return node;
                })();
            }
            return mediaConn;
        });
    };

    const sendReceipt = async (jid, participant, messageIds, type, receiptClass) => {
        if (!messageIds || messageIds.length === 0) {
            throw new Boom('missing ids in receipt');
        }
        const node = {
            tag: 'receipt',
            attrs: {
                id: messageIds[0]
            }
        };
        if (receiptClass) {
            node.attrs.class = receiptClass;
        }
        const isReadReceipt = type === 'read' || type === 'read-self';
        if (isReadReceipt) {
            node.attrs.t = unixTimestampSeconds().toString();
        }
        if (type === 'sender' && (isPnUser(jid) || isLidUser(jid) || isHostedPnUser(jid) || isHostedLidUser(jid))) {
            node.attrs.recipient = jidNormalizedUser(jid);
            node.attrs.to = participant;
        }
        else {
            node.attrs.to = jid;
            if (participant) {
                node.attrs.participant = participant;
            }
        }
        if (type) {
            node.attrs.type = type;
        }
        const remainingMessageIds = messageIds.slice(1);
        if (remainingMessageIds.length) {
            node.content = [
                {
                    tag: 'list',
                    attrs: {},
                    content: remainingMessageIds.map(id => ({
                        tag: 'item',
                        attrs: { id }
                    }))
                }
            ];
        }
        logger.debug({ attrs: node.attrs, messageIds }, 'sending receipt for messages');
        await sendNode(node);
    };

    const sendReceipts = async (keys, type) => {
        const recps = aggregateMessageKeysNotFromMe(keys);
        for (const { jid, participant, messageIds } of recps) {
            await sendReceipt(jid, participant, messageIds, type);
        }
    };

    const readMessages = async (keys) => {
        const privacySettings = await fetchPrivacySettings();

        const readType = privacySettings.readreceipts === 'all' ? 'read' : 'read-self';
        await sendReceipts(keys, readType);
    };

    const getUSyncDevices = async (jids, useCache, ignoreZeroDevices) => {
        const deviceResults = [];
        if (!useCache) {
            logger.debug('not using cache for devices');
        }
        const toFetch = [];
        const jidsWithUser = jids
            .map(jid => {
            const decoded = jidDecode(jid);
            const user = decoded?.user;
            const device = decoded?.device;
            const isExplicitDevice = typeof device === 'number' && device >= 0;
            if (isExplicitDevice && user) {
                deviceResults.push({
                    user,
                    device,
                    jid
                });
                return null;
            }
            jid = jidNormalizedUser(jid);
            return { jid, user };
        })
            .filter(jid => jid !== null);
        let mgetDevices;
        if (useCache && userDevicesCache.mget) {
            const usersToFetch = jidsWithUser.map(j => j?.user).filter(Boolean);
            mgetDevices = await userDevicesCache.mget(usersToFetch);
        }
        for (const { jid, user } of jidsWithUser) {
            if (useCache) {
                const devices = mgetDevices?.[user] ||
                    (userDevicesCache.mget ? undefined : (await userDevicesCache.get(user)));
                if (devices) {
                    const devicesWithJid = devices.map(d => ({
                        ...d,
                        jid: jidEncode(d.user, d.server, d.device)
                    }));
                    deviceResults.push(...devicesWithJid);
                    logger.trace({ user }, 'using cache for devices');
                }
                else {
                    toFetch.push(jid);
                }
            }
            else {
                toFetch.push(jid);
            }
        }
        if (!toFetch.length) {
            return deviceResults;
        }
        const requestedLidUsers = new Set();
        for (const jid of toFetch) {
            if (isLidUser(jid) || isHostedLidUser(jid)) {
                const user = jidDecode(jid)?.user;
                if (user)
                    requestedLidUsers.add(user);
            }
        }
        const query = new USyncQuery().withContext('message').withDeviceProtocol().withLIDProtocol();
        for (const jid of toFetch) {
            query.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(query);
        if (result) {

            const lidResults = result.list.filter(a => !!a.lid);
            if (lidResults.length > 0) {
                logger.trace('Storing LID maps from device call');
                await signalRepository.lidMapping.storeLIDPNMappings(lidResults.map(a => ({ lid: a.lid, pn: a.id })));

                try {
                    const lids = lidResults.map(a => a.lid);
                    if (lids.length) {
                        await assertSessions(lids, true);
                    }
                }
                catch (e) {
                    logger.warn({ e, count: lidResults.length }, 'failed to assert sessions for newly mapped LIDs');
                }
            }
            const extracted = extractDeviceJids(result?.list, authState.creds.me.id, authState.creds.me.lid, ignoreZeroDevices);
            const deviceMap = {};
            for (const item of extracted) {
                deviceMap[item.user] = deviceMap[item.user] || [];
                deviceMap[item.user]?.push(item);
            }

            for (const [user, userDevices] of Object.entries(deviceMap)) {
                const isLidUser = requestedLidUsers.has(user);

                for (const item of userDevices) {
                    const finalJid = isLidUser
                        ? jidEncode(user, item.server, item.device)
                        : jidEncode(item.user, item.server, item.device);
                    deviceResults.push({
                        ...item,
                        jid: finalJid
                    });
                    logger.debug({
                        user: item.user,
                        device: item.device,
                        finalJid,
                        usedLid: isLidUser
                    }, 'Processed device with LID priority');
                }
            }
            await devicesMutex.mutex(async () => {
                if (userDevicesCache.mset) {

                    await userDevicesCache.mset(Object.entries(deviceMap).map(([key, value]) => ({ key, value })));
                }
                else {
                    for (const key in deviceMap) {
                        if (deviceMap[key])
                            await userDevicesCache.set(key, deviceMap[key]);
                    }
                }
            });
            const userDeviceUpdates = {};
            for (const [userId, devices] of Object.entries(deviceMap)) {
                if (devices && devices.length > 0) {
                    userDeviceUpdates[userId] = devices.map(d => d.device?.toString() || '0');
                }
            }
            if (Object.keys(userDeviceUpdates).length > 0) {
                try {
                    await authState.keys.set({ 'device-list': userDeviceUpdates });
                    logger.debug({ userCount: Object.keys(userDeviceUpdates).length }, 'stored user device lists for bulk migration');
                }
                catch (error) {
                    logger.warn({ error }, 'failed to store user device lists');
                }
            }
        }
        return deviceResults;
    };

    const updateMemberLabel = async (jid, memberLabel, options = {}) => {
        const { showAdminBadge, additionalNodes, ...sendOptions } = options;
        const { label, showAdminBadge: appliedShowAdminBadge, content, node } = buildMemberLabelMessage(jid, memberLabel, { showAdminBadge });
        const messageId = await relayMessage(jid, content, {
            ...sendOptions,
            additionalNodes: [node, ...(additionalNodes ?? [])]
        });
        return { jid, label, showAdminBadge: appliedShowAdminBadge ?? null, messageId };
    };

    const removeMemberLabel = (jid, options = {}) => updateMemberLabel(jid, '', options);
    const assertSessions = async (jids, force) => {
        let didFetchNewSession = false;
        const uniqueJids = [...new Set(jids)];
        const jidsRequiringFetch = [];
        logger.debug({ jids }, 'assertSessions call with jids');
        for (const jid of uniqueJids) {
            if (!force) {
                const sessionValidation = await signalRepository.validateSession(jid);
                if (sessionValidation.exists) {
                    continue;
                }
            }
            jidsRequiringFetch.push(jid);
        }
        if (jidsRequiringFetch.length) {

            const wireJids = [
                ...jidsRequiringFetch.filter(jid => !!isLidUser(jid) || !!isHostedLidUser(jid)),
                ...((await signalRepository.lidMapping.getLIDsForPNs(jidsRequiringFetch.filter(jid => !!isPnUser(jid) || !!isHostedPnUser(jid)))) || []).map(a => a.lid)
            ];
            logger.debug({ jidsRequiringFetch, wireJids }, 'fetching sessions');
            const result = await query({
                tag: 'iq',
                attrs: {
                    xmlns: 'encrypt',
                    type: 'get',
                    to: S_WHATSAPP_NET
                },
                content: [
                    {
                        tag: 'key',
                        attrs: {},
                        content: wireJids.map(jid => {
                            const attrs = { jid };
                            if (force)
                                attrs.reason = 'identity';
                            return { tag: 'user', attrs };
                        })
                    }
                ]
            });
            await parseAndInjectE2ESessions(result, signalRepository);
            didFetchNewSession = true;
        }
        return didFetchNewSession;
    };
    const sendPeerDataOperationMessage = async (pdoMessage) => {

        if (!authState.creds.me?.id) {
            throw new Boom('Not authenticated');
        }
        const protocolMessage = {
            protocolMessage: {
                peerDataOperationRequestMessage: pdoMessage,
                type: proto.Message.ProtocolMessage.Type.PEER_DATA_OPERATION_REQUEST_MESSAGE
            }
        };
        const meJid = jidNormalizedUser(authState.creds.me.id);
        const msgId = await relayMessage(meJid, protocolMessage, {
            additionalAttributes: {
                category: 'peer',
                push_priority: 'high_force'
            },
            additionalNodes: [
                {
                    tag: 'meta',
                    attrs: { appdata: 'default' }
                }
            ]
        });
        return msgId;
    };
    const createParticipantNodes = async (recipientJids, message, extraAttrs, dsmMessage, patchInteractive = false) => {
        if (!recipientJids.length) {
            return { nodes: [], shouldIncludeDeviceIdentity: false };
        }
        const patched = await patchMessageBeforeSending(message, recipientJids);
        const perRecipient = Array.isArray(patched);
        const patchedMessages = perRecipient
            ? patched
            : recipientJids.map(jid => ({ recipientJid: jid, message: patched }));
        let shouldIncludeDeviceIdentity = false;
        const meId = authState.creds.me.id;
        const meLid = authState.creds.me?.lid;
        const meLidUser = meLid ? jidDecode(meLid)?.user : null;
        const encryptionPromises = patchedMessages.map(async ({ recipientJid: jid, message: patchedMessage }) => {
            try {
                if (!jid)
                    return null;
                let msgToEncrypt = patchedMessage;
                if (dsmMessage) {
                    const { user: targetUser } = jidDecode(jid);
                    const { user: ownPnUser } = jidDecode(meId);
                    const ownLidUser = meLidUser;
                    const isOwnUser = targetUser === ownPnUser || (ownLidUser && targetUser === ownLidUser);
                    const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                    if (isOwnUser && !isExactSenderDevice) {
                        msgToEncrypt = dsmMessage;
                        logger.debug({ jid, targetUser }, 'Using DSM for own device');
                    }
                }
                if (patchInteractive && !perRecipient) {
                    msgToEncrypt = patchInteractiveMessageForDevice(msgToEncrypt, jid);
                }
                const bytes = encodeWAMessage(msgToEncrypt);
                const mutexKey = jid;
                const node = await encryptionMutex.mutex(mutexKey, async () => {
                    const { type, ciphertext } = await signalRepository.encryptMessage({ jid, data: bytes });
                    if (type === 'pkmsg') {
                        shouldIncludeDeviceIdentity = true;
                    }
                    return {
                        tag: 'to',
                        attrs: { jid },
                        content: [
                            {
                                tag: 'enc',
                                attrs: { v: '2', type, ...(extraAttrs || {}) },
                                content: ciphertext
                            }
                        ]
                    };
                });
                return node;
            }
            catch (err) {
                logger.error({ jid, err }, 'Failed to encrypt for recipient');
                return null;
            }
        });
        const nodes = (await Promise.all(encryptionPromises)).filter(node => node !== null);
        if (recipientJids.length > 0 && nodes.length === 0) {
            throw new Boom('All encryptions failed', { statusCode: 500 });
        }
        return { nodes, shouldIncludeDeviceIdentity };
    };
    const createOwnParticipantNodes = async (recipientJids, message, extraAttrs, isDestination, patchInteractive = false) => {
        try {
            return await createParticipantNodes(recipientJids, message, extraAttrs, undefined, patchInteractive);
        }
        catch (err) {
            if (isDestination) {
                throw err;
            }
            logger.warn({ err, count: recipientJids.length }, 'could not encrypt for our other devices, sending without them');
            return { nodes: [], shouldIncludeDeviceIdentity: false };
        }
    };
    const relayMessage = async (jid, message, { messageId: msgId, participant, additionalAttributes, additionalNodes, useUserDevicesCache, useCachedGroupMetadata, addBizAttributes, statusJidList, mediaType: forcedMediaType, messageType: forcedMessageType, nativeFlowName, nativeFlowMetadata }) => {
        const meId = assertMeId(authState.creds);
        const meLid = authState.creds.me?.lid;
        const isRetryResend = Boolean(participant?.jid);
        let shouldIncludeDeviceIdentity = isRetryResend;
        const statusJid = 'status@broadcast';
        const { user, server } = jidDecode(jid);
        const isGroup = server === 'g.us';
        const isStatus = jid === statusJid;
        const isLid = server === 'lid';
        const isNewsletter = server === 'newsletter';
        const isGroupOrStatus = isGroup || isStatus;
        if (isStatus && !statusJidList?.length) {
            const reactionKey = normalizeMessageContent(message)?.reactionMessage?.key;
            statusJidList = [reactionKey?.participant, reactionKey?.participantAlt].filter(Boolean);
        }
        const finalJid = jid;
        msgId = msgId || generateMessageIDV2(meId);
        if (!isRetryResend) {
            rememberOutboundMessage(msgId, jid, message);
        }
        useUserDevicesCache = useUserDevicesCache !== false;
        useCachedGroupMetadata = useCachedGroupMetadata !== false && !isStatus;
        const participants = [];
        const destinationJid = !isStatus ? finalJid : statusJid;
        const binaryNodeContent = [];
        const devices = [];
        let reportingMessage;
        const meMsg = {
            deviceSentMessage: {
                destinationJid,
                message
            },
            messageContextInfo: message.messageContextInfo
        };
        const extraAttrs = {};
        if (participant) {
            if (!isGroup && !isStatus) {
                additionalAttributes = { ...additionalAttributes, device_fanout: 'false' };
            }
            const { user, device } = jidDecode(participant.jid);
            devices.push({
                user,
                device,
                jid: participant.jid
            });
        }
        await authState.keys.transaction(async () => {

            const innerMessage = normalizeMessageContent(message);
            const statusReactionKey = isStatus
                ? (innerMessage?.reactionMessage?.key ?? innerMessage?.encReactionMessage?.targetMessageKey ?? undefined)
                : undefined;
            const isStatusReaction = isStatus && Boolean(innerMessage?.reactionMessage || innerMessage?.encReactionMessage);
            const mediaType = forcedMediaType ?? getMediaType(innerMessage);
            if (mediaType) {
                extraAttrs['mediatype'] = mediaType;
            }
            const stanzaType = forcedMessageType ?? getMessageType(innerMessage);
            if (isNewsletter) {
                const patched = patchMessageBeforeSending ? await patchMessageBeforeSending(message, []) : message;
                const newsletterMessage = normalizeMessageContent(patched) ?? patched;
                if (newsletterMessage?.reactionMessage) {
                    const reactionKey = newsletterMessage.reactionMessage.key;
                    if (typeof reactionKey?.remoteJid === 'string' &&
                        jidNormalizedUser(reactionKey.remoteJid) !== jidNormalizedUser(jid)) {
                        throw new Boom('Channel reaction key must match the destination channel', { statusCode: 400 });
                    }
                    const serverId = reactionKey?.server_id;
                    if (!serverId) {
                        throw new Boom('Channel reactions require the original server ID (server_id). Wait for the ACK or use the key from messages.update.', { statusCode: 400 });
                    }
                    const reactionText = newsletterMessage.reactionMessage.text;
                    const reactionStanza = {
                        tag: 'message',
                        attrs: {
                            to: jid,
                            id: msgId,
                            type: 'reaction',
                            server_id: serverId,
                            ...(reactionText ? {} : { edit: '7' }),
                            ...(additionalAttributes || {})
                        },
                        content: [
                            {
                                tag: 'reaction',
                                attrs: reactionText ? { code: reactionText } : {}
                            }
                        ]
                    };
                    logger.debug({ msgId, serverId }, `sending newsletter reaction to ${jid}`);
                    await sendNode(reactionStanza);
                    return;
                }
                const bytes = encodeNewsletterMessage(patched);

                if (additionalNodes && additionalNodes.length > 0) {
                    ;
                    binaryNodeContent.push(...additionalNodes);
                }

                const questionType = message?.questionMessage
                    ? 'question'
                    : message?.questionReplyMessage
                        ? 'reply'
                        : message?.questionResponseMessage
                            ? 'response'
                            : undefined;
                if (questionType) {
                    const metaNode = binaryNodeContent.find(node => node?.tag === 'meta');
                    if (metaNode) {
                        metaNode.attrs = { ...metaNode.attrs, questiontype: questionType };
                    }
                    else {
                        binaryNodeContent.push({
                            tag: 'meta',
                            attrs: { questiontype: questionType },
                            content: undefined
                        });
                    }
                }
                binaryNodeContent.push({
                    tag: 'plaintext',
                    attrs: extraAttrs,
                    content: bytes
                });
                const stanza = {
                    tag: 'message',
                    attrs: {
                        to: jid,
                        id: msgId,
                        type: stanzaType,
                        ...(additionalAttributes || {})
                    },
                    content: binaryNodeContent
                };
                logger.debug({ msgId }, `sending newsletter message to ${jid}`);
                await sendNode(stanza);
                return;
            }

            const isNeedMetaAttrs = innerMessage?.pinInChatMessage || innerMessage?.keepInChatMessage || innerMessage?.reactionMessage;

            const isGroupStatus = message?.groupStatusMessage || message?.groupStatusMessageV2;
            const isPollUpdate = innerMessage?.pollUpdateMessage;
            if (isNeedMetaAttrs || isGroupStatus || isPollUpdate) {
                const metaAttrs = {};
                if (isNeedMetaAttrs) {
                    metaAttrs.content_type = 'add_on';
                }
                if (isPollUpdate && !isGroupStatus) {
                    metaAttrs.polltype = 'vote';
                }
                if (isGroupStatus) {
                    metaAttrs.is_group_status = 'true';
                }
                binaryNodeContent.push({
                    tag: 'meta',
                    attrs: metaAttrs,
                    content: undefined
                });
            }
            if (isNeedMetaAttrs || innerMessage?.protocolMessage?.memberLabel || innerMessage?.protocolMessage?.editedMessage || innerMessage?.protocolMessage?.mediaNotifyMessage) {
                extraAttrs['decrypt-fail'] = 'hide';
            }

            if (innerMessage?.interactiveResponseMessage?.nativeFlowResponseMessage) {
                extraAttrs['native_flow_name'] = innerMessage.interactiveResponseMessage.nativeFlowResponseMessage.name;
            }
            if (isGroupOrStatus && !isRetryResend && !isStatusReaction) {
                const [groupData, senderKeyMap] = await Promise.all([
                    (async () => {
                        let groupData = useCachedGroupMetadata && cachedGroupMetadata ? await cachedGroupMetadata(jid) : undefined;
                        if (isUsableGroupMetadata(groupData)) {
                            logger.trace({ jid, participants: groupData.participants.length, addressingMode: groupData.addressingMode }, 'using cached group metadata');
                        }
                        else if (!isStatus) {
                            if (groupData) {
                                logger.debug({ jid, reason: describeUnusableGroupMetadata(groupData) }, 'cached group metadata is not usable, fetching it so the addressing mode is not guessed');
                            }
                            groupData = await groupMetadata(jid);
                        }
                        return groupData;
                    })(),
                    (async () => {
                        if (!participant && !isStatus) {

                            const result = await authState.keys.get('sender-key-memory', [jid]);
                            return result[jid] || {};
                        }
                        return {};
                    })()
                ]);
                const participantsList = groupData ? groupData.participants.map(p => p.id) : [];
                if (groupData?.ephemeralDuration && groupData.ephemeralDuration > 0) {
                    additionalAttributes = {
                        ...additionalAttributes,
                        expiration: groupData.ephemeralDuration.toString()
                    };
                }
                if (isStatus && statusJidList) {
                    participantsList.push(...statusJidList);
                }
                const additionalDevices = await getUSyncDevices(participantsList, !!useUserDevicesCache, false);
                devices.push(...additionalDevices);
                if (isGroup) {
                    additionalAttributes = {
                        ...additionalAttributes,
                        addressing_mode: groupData?.addressingMode || 'lid'
                    };
                }
                const patched = await patchMessageBeforeSending(message);
                if (Array.isArray(patched)) {
                    throw new Boom('Per-jid patching is not supported in groups');
                }
                const groupAddressingMode = additionalAttributes?.['addressing_mode'] || groupData?.addressingMode || 'lid';
                const groupSenderIdentity = groupAddressingMode === 'lid' && meLid ? meLid : meId;
                let toEncode = patched;
                if (config.inlineSenderKeyDistribution !== false && isGroup && !patched.senderKeyDistributionMessage) {
                    try {
                        if (await signalRepository.hasSenderKey({ group: destinationJid, meId: groupSenderIdentity })) {
                            const inlineSkdm = await signalRepository.getSenderKeyDistributionMessage({
                                group: destinationJid,
                                meId: groupSenderIdentity
                            });
                            toEncode = {
                                ...patched,
                                senderKeyDistributionMessage: {
                                    groupId: destinationJid,
                                    axolotlSenderKeyDistributionMessage: inlineSkdm
                                }
                            };
                        }
                    }
                    catch (err) {
                        logger.warn({ err, jid: destinationJid }, 'failed to inline the sender key distribution message');
                    }
                }
                const bytes = encodeWAMessage(toEncode);
                reportingMessage = toEncode;
                const { ciphertext, senderKeyDistributionMessage } = await signalRepository.encryptGroupMessage({
                    group: destinationJid,
                    data: bytes,
                    meId: groupSenderIdentity
                });
                const senderKeyRecipients = pickSenderKeyRecipients(devices, senderKeyMap, {
                    force: !!participant,
                    skip: device => isHostedLidUser(device.jid) || isHostedPnUser(device.jid) || device.device === 99
                });
                if (senderKeyRecipients.length) {
                    logger.debug({ senderKeyJids: senderKeyRecipients }, 'sending new sender key');
                    const senderKeyMsg = {
                        senderKeyDistributionMessage: {
                            axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage,
                            groupId: destinationJid
                        }
                    };
                    const senderKeySessionTargets = senderKeyRecipients;
                    await assertSessions(senderKeySessionTargets);
                    const result = await createParticipantNodes(senderKeyRecipients, senderKeyMsg, extraAttrs);
                    shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || result.shouldIncludeDeviceIdentity;
                    participants.push(...result.nodes);
                    const { skipped } = commitSenderKeyDelivery(senderKeyMap, senderKeyRecipients, result.nodes);
                    if (skipped.length) {
                        logger.warn({ jid, skipped }, 'sender key did not reach every device, leaving them unmarked so the next send retries');
                    }
                }
                binaryNodeContent.push({
                    tag: 'enc',
                    attrs: { v: '2', type: 'skmsg', ...extraAttrs },
                    content: ciphertext
                });
                await authState.keys.set({ 'sender-key-memory': { [jid]: senderKeyMap } });
            }
            else if (isStatusReaction) {
                const meForStatus = jidNormalizedUser(meLid || meId);
                const { user: ownPnUser } = jidDecode(meId);
                const { user: ownLidUser } = meLid ? jidDecode(meLid) : { user: null };
                const isOwnJid = (targetJid) => {
                    const { user: targetUser } = jidDecode(targetJid) || {};
                    return targetUser === ownPnUser || (ownLidUser && targetUser === ownLidUser);
                };
                const rawTargets = [];
                if (statusReactionKey?.participant) {
                    rawTargets.push(statusReactionKey.participant);
                }
                else if (statusReactionKey?.fromMe) {
                    rawTargets.push(meForStatus);
                }
                else if (statusJidList?.length) {
                    rawTargets.push(...statusJidList);
                }
                if (!rawTargets.length) {
                    throw new Boom('Status reaction requires the status participant in key.participant or statusJidList', {
                        statusCode: 400
                    });
                }
                const resolvedTargets = await Promise.all(rawTargets.map(async target => {
                    const normalized = jidNormalizedUser(target);
                    if (isOwnJid(normalized)) {
                        return meForStatus;
                    }
                    if (isPnUser(normalized)) {
                        const lid = await getLIDForPN(normalized).catch(() => null);
                        if (lid) {
                            return jidNormalizedUser(lid);
                        }
                    }
                    return normalized;
                }));
                const targetUsers = [...new Set([...resolvedTargets, meForStatus])];
                const statusDevices = await getUSyncDevices(targetUsers, !!useUserDevicesCache, false);
                const meRecipients = [];
                const otherRecipients = [];
                const seenDevices = new Set();
                for (const device of statusDevices) {
                    const deviceJid = device.jid;
                    if (seenDevices.has(deviceJid) ||
                        deviceJid === meId ||
                        (meLid && deviceJid === meLid) ||
                        isJidBot(deviceJid) ||
                        isHostedLidUser(deviceJid) ||
                        isHostedPnUser(deviceJid) ||
                        device.device === 99) {
                        continue;
                    }
                    seenDevices.add(deviceJid);
                    if (isOwnJid(deviceJid)) {
                        meRecipients.push(deviceJid);
                    }
                    else {
                        otherRecipients.push(deviceJid);
                    }
                }
                await assertSessions([...meRecipients, ...otherRecipients]);
                const [meResult, otherResult] = await Promise.all([
                    createOwnParticipantNodes(meRecipients, meMsg, extraAttrs, !otherRecipients.length),
                    createParticipantNodes(otherRecipients, message, extraAttrs)
                ]);
                participants.push(...meResult.nodes, ...otherResult.nodes);
                shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity ||
                    meResult.shouldIncludeDeviceIdentity ||
                    otherResult.shouldIncludeDeviceIdentity;
                reportingMessage = undefined;
                binaryNodeContent.push({ tag: 'enc', attrs: { v: '2', type: 'skmsg' } });
            }
            else {

                let ownId = meId;
                if (isLid && meLid) {
                    ownId = meLid;
                    logger.debug({ to: jid, ownId }, 'Using LID identity for @lid conversation');
                }
                else {
                    logger.debug({ to: jid, ownId }, 'Using PN identity for @s.whatsapp.net conversation');
                }
                const { user: ownUser } = jidDecode(ownId);
                if (!participant) {
                    const patchedForReporting = await patchMessageBeforeSending(message, [jid]);
                    reportingMessage = Array.isArray(patchedForReporting)
                        ? patchedForReporting.find(item => item.recipientJid === jid) || patchedForReporting[0]
                        : patchInteractiveMessageForDevice(patchedForReporting, jid);
                }
                if (!isRetryResend) {
                    const targetUserServer = isLid ? 'lid' : 's.whatsapp.net';
                    devices.push({
                        user,
                        device: 0,
                        jid: jidEncode(user, targetUserServer, 0)
                    });
                    if (user !== ownUser) {
                        const ownUserServer = isLid ? 'lid' : 's.whatsapp.net';
                        const ownUserForAddressing = isLid && meLid ? jidDecode(meLid).user : jidDecode(meId).user;
                        devices.push({
                            user: ownUserForAddressing,
                            device: 0,
                            jid: jidEncode(ownUserForAddressing, ownUserServer, 0)
                        });
                    }
                    if (additionalAttributes?.['category'] !== 'peer') {

                        devices.length = 0;

                        const senderIdentity = isLid && meLid
                            ? jidEncode(jidDecode(meLid)?.user, 'lid', undefined)
                            : jidEncode(jidDecode(meId)?.user, 's.whatsapp.net', undefined);

                        const sessionDevices = await getUSyncDevices([senderIdentity, jid], true, false);
                        devices.push(...sessionDevices);
                        logger.debug({
                            deviceCount: devices.length,
                            devices: devices.map(d => `${d.user}:${d.device}@${jidDecode(d.jid)?.server}`)
                        }, 'Device enumeration complete with unified addressing');
                    }
                }
                const allRecipients = [];
                const meRecipients = [];
                const otherRecipients = [];
                const { user: mePnUser } = jidDecode(meId);
                const { user: meLidUser } = meLid ? jidDecode(meLid) : { user: null };
                for (const { user, jid } of devices) {
                    const isExactSenderDevice = jid === meId || (meLid && jid === meLid);
                    if (isExactSenderDevice) {
                        logger.debug({ jid, meId, meLid }, 'Skipping exact sender device (whatsmeow pattern)');
                        continue;
                    }

                    const isMe = user === mePnUser || user === meLidUser;
                    if (isMe) {
                        meRecipients.push(jid);
                    }
                    else {
                        otherRecipients.push(jid);
                    }
                    allRecipients.push(jid);
                }
                await assertSessions(allRecipients);
                const firstButtonName = normalizeMessageContent(message)?.interactiveMessage?.nativeFlowMessage?.buttons?.[0]?.name;
                const patchInteractive = additionalAttributes?.['category'] !== 'peer'
                    && (!nativeFlowName || nativeFlowName === 'mixed')
                    && firstButtonName !== 'form_message';
                const [{ nodes: meNodes, shouldIncludeDeviceIdentity: s1 }, { nodes: otherNodes, shouldIncludeDeviceIdentity: s2 }] = await Promise.all([
                    createOwnParticipantNodes(meRecipients, meMsg || message, extraAttrs, !otherRecipients.length, patchInteractive),
                    createParticipantNodes(otherRecipients, message, extraAttrs, meMsg, patchInteractive)
                ]);
                participants.push(...meNodes);
                participants.push(...otherNodes);
                if (meRecipients.length > 0 || otherRecipients.length > 0) {
                    extraAttrs['phash'] = generateParticipantHashV2([...meRecipients, ...otherRecipients]);
                }
                shouldIncludeDeviceIdentity = shouldIncludeDeviceIdentity || s1 || s2;
            }
            if (isRetryResend) {
                const isParticipantLid = isLidUser(participant.jid);
                const isMe = areJidsSameUser(participant.jid, isParticipantLid ? meLid : meId);
                let messageToSend = message;
                if (isGroupOrStatus && !isStatusReaction) {
                    let groupSenderIdentity;
                    if (meLid && (await signalRepository.hasSenderKey({ group: destinationJid, meId: meLid }))) {
                        groupSenderIdentity = meLid;
                    }
                    else if (await signalRepository.hasSenderKey({ group: destinationJid, meId })) {
                        groupSenderIdentity = meId;
                    }
                    if (groupSenderIdentity) {
                        try {
                            const skdm = await signalRepository.getSenderKeyDistributionMessage({
                                group: destinationJid,
                                meId: groupSenderIdentity
                            });
                            messageToSend = {
                                ...message,
                                senderKeyDistributionMessage: {
                                    groupId: destinationJid,
                                    axolotlSenderKeyDistributionMessage: skdm
                                }
                            };
                        }
                        catch (err) {
                            logger.warn({ err, jid: destinationJid }, 'failed to build SKDM for retry, sending without it');
                        }
                    }
                }
                const retryMessage = isMe
                    ? {
                        deviceSentMessage: {
                            destinationJid,
                            message: messageToSend
                        },
                        messageContextInfo: messageToSend.messageContextInfo
                    }
                    : messageToSend;
                const encodedMessageToSend = encodeWAMessage(isGroupOrStatus
                    ? retryMessage
                    : patchInteractiveMessageForDevice(retryMessage, participant.jid));
                const { type, ciphertext: encryptedContent } = await signalRepository.encryptMessage({
                    data: encodedMessageToSend,
                    jid: participant.jid
                });
                binaryNodeContent.push({
                    tag: 'enc',
                    attrs: {
                        v: '2',
                        type,
                        count: (participant.count || 0).toString()
                    },
                    content: encryptedContent
                });
            }
            if (participants.length) {
                if (additionalAttributes?.['category'] === 'peer') {
                    const peerNode = participants[0]?.content?.[0];
                    if (peerNode) {
                        binaryNodeContent.push(peerNode);
                    }
                }
                else {
                    binaryNodeContent.push({
                        tag: 'participants',
                        attrs: {},
                        content: participants
                    });
                }
            }
            const stanza = {
                tag: 'message',
                attrs: {
                    id: msgId,
                    to: destinationJid,
                    type: stanzaType,
                    ...(additionalAttributes || {})
                },
                content: binaryNodeContent
            };

            if (participant) {
                if (isJidGroup(destinationJid) || isStatusReaction) {
                    stanza.attrs.to = destinationJid;
                    stanza.attrs.participant = participant.jid;
                }
                else if (areJidsSameUser(participant.jid, meId)) {
                    stanza.attrs.to = participant.jid;
                    stanza.attrs.recipient = destinationJid;
                }
                else {
                    stanza.attrs.to = participant.jid;
                }
            }
            else {
                stanza.attrs.to = destinationJid;
            }
            if (shouldIncludeDeviceIdentity) {
                ;
                stanza.content.push({
                    tag: 'device-identity',
                    attrs: {},
                    content: encodeSignedDeviceIdentity(authState.creds.account, true)
                });
                logger.debug({ jid }, 'adding device identity');
            }
            if (!isNewsletter &&
                !isRetryResend &&
                reportingMessage?.messageContextInfo?.messageSecret &&
                shouldIncludeReportingToken(reportingMessage)) {
                try {
                    const encoded = proto.Message.encode(reportingMessage).finish();
                    const reportingKey = {
                        id: msgId,
                        fromMe: true,
                        remoteJid: destinationJid,
                        participant: participant?.jid
                    };
                    const reportingNode = await getMessageReportingToken(encoded, reportingMessage, reportingKey);
                    if (reportingNode) {
                        ;
                        stanza.content.push(reportingNode);
                        logger.trace({ jid }, 'added reporting token to message');
                    }
                }
                catch (error) {
                    logger.warn({ jid, trace: error?.stack }, 'failed to attach reporting token');
                }
            }

            const isPeerMessage = additionalAttributes?.['category'] === 'peer';
            const is1on1Send = !isGroup && !isRetryResend && !isStatus && !isNewsletter && !isPeerMessage;

            const tcTokenJid = is1on1Send ? await resolveTcTokenJid(destinationJid, getLIDForPN) : destinationJid;
            const contactTcTokenData = is1on1Send ? await authState.keys.get('tctoken', [tcTokenJid]) : {};
            const existingTokenEntry = contactTcTokenData[tcTokenJid];
            let tcTokenBuffer = existingTokenEntry?.token;

            if (tcTokenBuffer?.length && isTcTokenExpired(existingTokenEntry?.timestamp)) {
                logger.debug({ jid: destinationJid, timestamp: existingTokenEntry?.timestamp }, 'tctoken expired, clearing');
                tcTokenBuffer = undefined;

                const cleared = existingTokenEntry?.senderTimestamp !== undefined
                    ? { token: Buffer.alloc(0), senderTimestamp: existingTokenEntry.senderTimestamp }
                    : null;
                try {
                    await authState.keys.set({ tctoken: { [tcTokenJid]: cleared } });
                }
                catch (err) {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'failed to persist tctoken expiry cleanup');
                }
            }
            if (tcTokenBuffer?.length && sock.serverProps.privacyTokenOn1to1) {
                ;
                stanza.content.push({
                    tag: 'tctoken',
                    attrs: {},
                    content: tcTokenBuffer
                });
            }
            let alreadyHasBizNode = false;
            if (additionalNodes && additionalNodes.length > 0) {
                ;
                stanza.content.push(...additionalNodes);
                alreadyHasBizNode = !addBizAttributes &&
                    additionalNodes.some(node => node.tag === 'biz');
            }

            if ((!alreadyHasBizNode && shouldIncludeBizBinaryNode(innerMessage)) || addBizAttributes) {
                const bizNode = getBizBinaryNode(innerMessage, { nativeFlowName, nativeFlowMetadata, logger });
                stanza.content.push(bizNode);
            }
            if (isStatusReaction) {
                const meta = stanza.content.find(node => node.tag === 'meta');
                if (meta) {
                    meta.attrs.content_type = 'add_on';
                }
                else {
                    stanza.content.push({ tag: 'meta', attrs: { content_type: 'add_on' } });
                }
            }
            logger.debug({ msgId }, `sending message to ${participants.length} devices`);
            await sendNode(stanza);

            const isProtocolMsg = !!innerMessage?.protocolMessage;
            const isBotOrPSA = destinationJid === PSA_WID || isJidBot(destinationJid) || isJidMetaAI(destinationJid);
            if (is1on1Send &&
                !isProtocolMsg &&
                !isBotOrPSA &&
                shouldSendNewTcToken(existingTokenEntry?.senderTimestamp) &&
                !inFlightTcTokenIssuance.has(tcTokenJid)) {
                inFlightTcTokenIssuance.add(tcTokenJid);
                const issueTimestamp = unixTimestampSeconds();
                const getPNForLID = signalRepository.lidMapping.getPNForLID.bind(signalRepository.lidMapping);
                resolveIssuanceJid(destinationJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, getPNForLID)
                    .then(issueJid => issuePrivacyTokens([issueJid], issueTimestamp))
                    .then(async (result) => {
                    await storeTcTokensFromIqResult({
                        result,
                        fallbackJid: tcTokenJid,
                        keys: authState.keys,
                        getLIDForPN
                    });
                    const currentData = await authState.keys.get('tctoken', [tcTokenJid]);
                    const currentEntry = currentData[tcTokenJid];
                    const indexWrite = await buildMergedTcTokenIndexWrite(authState.keys, [tcTokenJid]);
                    await authState.keys.set({
                        tctoken: {
                            [tcTokenJid]: {
                                token: Buffer.alloc(0),
                                ...currentEntry,
                                senderTimestamp: issueTimestamp
                            },
                            ...indexWrite
                        }
                    });
                })
                    .catch(err => {
                    logger.debug({ jid: destinationJid, err: err?.message }, 'fire-and-forget tctoken issuance failed');
                })
                    .finally(() => {
                    inFlightTcTokenIssuance.delete(tcTokenJid);
                });
            }

            if (messageRetryManager && !participant) {
                messageRetryManager.addRecentMessage(destinationJid, msgId, message);
            }
        }, meId);
        return msgId;
    };
    const getMessageType = (message) => {
        if (!message)
            return 'text';
        if (message.reactionMessage || message.encReactionMessage) {
            return 'reaction';
        }
        if (message.pollCreationMessage ||
            message.pollCreationMessageV2 ||
            message.pollCreationMessageV3 ||
            message.pollCreationMessageV5 ||
            message.pollCreationMessageV6 ||
            message.pollResultSnapshotMessage ||
            message.pollResultSnapshotMessageV3 ||
            message.pollUpdateMessage) {
            return 'poll';
        }
        if (message.eventMessage) {
            return 'event';
        }
        if (getMediaType(message) !== '') {
            return 'media';
        }
        return 'text';
    };
    const getMediaType = (message) => {
        if (message.albumMessage) {
            return 'collection';
        }
        else if (message.imageMessage) {
            return 'image';
        }
        else if (message.videoMessage) {
            return message.videoMessage.gifPlayback ? 'gif' : 'video';
        }
        else if (message.stickerMessage) {
            return message.stickerMessage.isLottie ? '1p_sticker' : message.stickerMessage.isAvatar ? 'avatar_sticker' : 'sticker';
        }
        else if (message.audioMessage) {
            return message.audioMessage.ptt ? 'ptt' : 'audio';
        }
        else if (message.contactMessage) {
            return 'vcard';
        }
        else if (message.documentMessage) {
            return 'document';
        }
        else if (message.contactsArrayMessage) {
            return 'contact_array';
        }
        else if (message.liveLocationMessage) {
            return 'livelocation';
        }
        else if (message.stickerPackMessage) {
            return 'sticker_pack';
        }
        else if (message.listMessage) {
            return 'list';
        }
        else if (message.listResponseMessage) {
            return 'list_response';
        }
        else if (message.buttonsResponseMessage) {
            return 'buttons_response';
        }
        else if (message.orderMessage) {
            return 'order';
        }
        else if (message.productMessage) {
            return 'product';
        }
        else if (message.interactiveResponseMessage) {
            return 'native_flow_response';
        }
        else if (message.extendedTextMessage?.matchedText || message.groupInviteMessage) {
            return 'url';
        }

        else if ((message.extendedTextMessage?.text || message.conversation || '').includes('://wa.me/c/')) {
            return 'cataloglink';
        }
        else if ((message.extendedTextMessage?.text || message.conversation || '').includes('://wa.me/p/')) {
            return 'productlink';
        }
        return '';
    };
    const issuePrivacyTokens = async (jids, timestamp) => {
        const t = (timestamp ?? unixTimestampSeconds()).toString();
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'privacy'
            },
            content: [
                {
                    tag: 'tokens',
                    attrs: {},
                    content: jids.map(jid => ({
                        tag: 'token',
                        attrs: {
                            jid: jidNormalizedUser(jid),
                            t,
                            type: 'trusted_contact'
                        }
                    }))
                }
            ]
        });
        return result;
    };
    const waUploadToServer = getWAUploadToServer(config, refreshMediaConn);
    const waitForMsgMediaUpdate = bindWaitForEvent(ev, 'messages.media-update');
    registerSocketEndHandler(() => {
        if (!config.userDevicesCache && userDevicesCache.close) {
            userDevicesCache.close();
        }
        mediaConn = undefined;
        if (messageRetryManager) {
            messageRetryManager.clear();
        }
    });
    const sendHD = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const isVideo = !!content.video;
        const media = isVideo ? content.video : content.image;
        if (!media) {
            throw new Boom('sendHD needs { image } or { video }', { statusCode: 400 });
        }
        const hdSource = (content.hd && content.hd !== true) ? content.hd : media;
        const parentContent = { ...content };
        delete parentContent.hd;
        const mediaKey = isVideo ? 'videoMessage' : 'imageMessage';
        const parentPaired = isVideo ? proto.ContextInfo.PairedMediaType.SD_VIDEO_PARENT : proto.ContextInfo.PairedMediaType.SD_IMAGE_PARENT;
        const childPaired = isVideo ? proto.ContextInfo.PairedMediaType.HD_VIDEO_CHILD : proto.ContextInfo.PairedMediaType.HD_IMAGE_CHILD;
        const association = isVideo ? AssociationType.HD_VIDEO_DUAL_UPLOAD : AssociationType.HD_IMAGE_DUAL_UPLOAD;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const relayOpts = {
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes,
            nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata
        };
        const emit = message => {
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(message, 'append')); });
            }
        };
        const parent = await generateWAMessage(jid, parentContent, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const parentInner = normalizeMessageContent(parent.message);
        parentInner[mediaKey].contextInfo = { ...(parentInner[mediaKey].contextInfo || {}), pairedMediaType: parentPaired };
        await relayMessage(jid, parent.message, { messageId: parent.key.id, ...relayOpts });
        emit(parent);
        const child = await generateWAMessage(jid, isVideo ? { video: hdSource } : { image: hdSource }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        const childInner = normalizeMessageContent(child.message);
        childInner[mediaKey].contextInfo = { ...(childInner[mediaKey].contextInfo || {}), pairedMediaType: childPaired };
        child.message.messageContextInfo = { ...(child.message.messageContextInfo || {}), messageAssociation: { parentMessageKey: parent.key, associationType: association } };
        await relayMessage(jid, child.message, { messageId: child.key.id, ...relayOpts });
        emit(child);
        return parent;
    };
    const sendImgVid = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const { image, video, caption } = content;
        if (!image || !video) {
            throw new Boom('sendImgVid needs { image, video }', { statusCode: 400 });
        }
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options
        };
        const relayOpts = {
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes
        };
        const emit = message => {
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(message, 'append')); });
            }
        };
        const parent = await generateWAMessage(jid, { image, caption }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        await relayMessage(jid, parent.message, { messageId: parent.key.id, ...relayOpts });
        emit(parent);
        const child = await generateWAMessage(jid, { video }, { ...genOpts, messageId: generateMessageIDV2(userJid) });
        child.message.messageContextInfo = { ...(child.message.messageContextInfo || {}), messageAssociation: { associationType: AssociationType.MOTION_PHOTO, parentMessageKey: parent.key } };
        await relayMessage(jid, child.message, { messageId: child.key.id, ...relayOpts });
        emit(child);
        return parent;
    };
    const sendStAudioMessage = async (jid, content, options = {}) => {
        const userJid = authState.creds.me.id;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options,
            jid
        };
        const message = await prepareAudioStickerMessage(content, genOpts);
        const fullMsg = generateWAMessageFromContent(jid, message, {
            ...genOpts,
            messageId: generateMessageIDV2(userJid)
        });
        await relayMessage(jid, fullMsg.message, {
            messageId: fullMsg.key.id,
            useCachedGroupMetadata: options.useCachedGroupMetadata,
            statusJidList: options.statusJidList,
            additionalAttributes: options.additionalAttributes,
            additionalNodes: options.additionalNodes,
            nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata
        });
        if (config.emitOwnEvents) {
            process.nextTick(() => { messageMutex.mutex(() => upsertMessage(fullMsg, 'append')); });
        }
        return fullMsg;
    };
    const setThemeGroup = async (jid, content, options = {}) => {
        if (!isJidGroup(jid)) {
            throw new Boom('setThemeGroup only accepts a group jid', { statusCode: 400, data: { jid } });
        }
        if (isChatThemeExample(content)) {
            return getChatThemeExamples();
        }
        const userJid = authState.creds.me.id;
        const genOpts = {
            logger,
            userJid,
            upload: waUploadToServer,
            mediaCache: config.mediaCache,
            options: config.options,
            ...options,
            jid
        };
        const messages = await prepareChatThemeMessages(content, genOpts);
        let fullMsg;
        for (const message of messages) {
            const currentMsg = generateWAMessageFromContent(jid, message, {
                ...genOpts,
                messageId: generateMessageIDV2(userJid)
            });
            fullMsg = currentMsg;
            await relayMessage(jid, currentMsg.message, {
                messageId: currentMsg.key.id,
                mediaType: 'chat_theme',
                messageType: 'media',
                useCachedGroupMetadata: options.useCachedGroupMetadata,
                statusJidList: options.statusJidList,
                additionalAttributes: options.additionalAttributes,
                additionalNodes: options.additionalNodes,
                nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata
            });
            if (config.emitOwnEvents) {
                process.nextTick(() => { messageMutex.mutex(() => upsertMessage(currentMsg, 'append')); });
            }
        }
        return fullMsg;
    };
    const resetGroupSenderKey = async (jid) => {
        if (!isJidGroup(jid)) {
            throw new Boom('resetGroupSenderKey needs a group jid', { statusCode: 400 });
        }
        const stored = await authState.keys.get('sender-key-memory', [jid]);
        const summary = senderKeyResetSummary(stored, jid);
        const meIds = [authState.creds.me?.id, authState.creds.me?.lid].filter(Boolean);
        const rotation = signalRepository.rotateGroupSenderKey
            ? await signalRepository.rotateGroupSenderKey({ group: jid, meIds })
            : { rotated: 0 };
        await authState.keys.set({ 'sender-key-memory': { [jid]: null } });
        const result = { ...summary, rotated: rotation.rotated };
        logger.info(result, 'rotated group sender key, the next send creates and distributes a fresh key');
        return result;
    };
    const pendingSenderKeyRotations = new Set();
    ev.on('group-participants.update', ({ id, action }) => {
        if (!isJidGroup(id) || !['remove', 'modify'].includes(action) || pendingSenderKeyRotations.has(id)) {
            return;
        }
        pendingSenderKeyRotations.add(id);
        resetGroupSenderKey(id)
            .catch(err => logger.warn({ err, jid: id }, 'failed to rotate group sender key after participant change'))
            .finally(() => pendingSenderKeyRotations.delete(id));
    });
    return {
        ...sock,
        userDevicesCache,
        devicesMutex,
        issuePrivacyTokens,
        assertSessions,
        relayMessage,
        sendHD,
        sendImgVid,
        sendStAudioMessage,
        setThemeGroup,
        setThemGroup: setThemeGroup,
        setTgemGroup: setThemeGroup,
        outboundResendCache,
        sendReceipt,
        sendReceipts,
        readMessages,
        refreshMediaConn,

        getMediaHost: () => mediaHost,
        waUploadToServer,
        fetchPrivacySettings,
        sendPeerDataOperationMessage,
        createParticipantNodes,
        getUSyncDevices,
        messageRetryManager,
        resetGroupSenderKey,
        updateMemberLabel,
        removeMemberLabel,
        updateMediaMessage: async (message) => {
            const stickerPack = extractMessageContent(message.message)?.stickerPackMessage;
            const content = stickerPack ? undefined : assertMediaContent(message.message);
            const mediaKey = (stickerPack ?? content).mediaKey;
            const meId = authState.creds.me.id;
            const node = encryptMediaRetryRequest(message.key, mediaKey, meId);
            let error = undefined;
            await Promise.all([
                sendNode(node),
                waitForMsgMediaUpdate(async (update) => {
                    const result = update.find(c => c.key.id === message.key.id);
                    if (result) {
                        if (result.error) {
                            error = result.error;
                        }
                        else {
                            try {
                                const media = decryptMediaRetryData(result.media, mediaKey, result.key.id);
                                if (media.result !== proto.MediaRetryNotification.ResultType.SUCCESS) {
                                    const resultStr = proto.MediaRetryNotification.ResultType[media.result];
                                    throw new Boom(`Media re-upload failed by device (${resultStr})`, {
                                        data: media,
                                        statusCode: getStatusCodeForMediaRetry(media.result) || 404
                                    });
                                }
                                if (!media.directPath) {
                                    throw new Boom('Media re-upload returned no directPath', { data: media, statusCode: 502 });
                                }
                                if (stickerPack) {
                                    stickerPack.directPath = media.directPath;
                                }
                                else {
                                    content.directPath = media.directPath;
                                    content.url = getUrlFromDirectPath(media.directPath, mediaHost);
                                }
                                logger.debug({ directPath: media.directPath, key: result.key }, 'media update successful');
                            }
                            catch (err) {
                                error = err;
                            }
                        }
                        return true;
                    }
                })
            ]);
            if (error) {
                throw error;
            }
            ev.emit('messages.update', [{ key: message.key, update: { message: message.message } }]);
            return message;
        },

        sendMessage: async (jid, content, options = {}) => {
            const userJid = authState.creds.me.id;

            const richBuilder = !Array.isArray(jid) && (content?.aiRich ?? content?.genAI);
            if (richBuilder && typeof richBuilder.send === 'function' && typeof richBuilder.build === 'function') {
                return richBuilder.send(jid, options);
            }

            if (content?.hd && (content.image || content.video) && !Array.isArray(jid)) {
                return sendHD(jid, content, options);
            }

            if (content?.image && content?.video && !Array.isArray(jid)) {
                return sendImgVid(jid, content, options);
            }

            if (Array.isArray(jid)) {
                const { delayMs = 1500 } = options;
                const allUsers = new Set();
                const fullMsg = await generateWAMessage('status@broadcast', content, {
                    logger,
                    userJid,
                    upload: waUploadToServer,
                    mediaCache: config.mediaCache,
                    options: config.options,
                    ...options,
                    messageId: generateMessageIDV2(userJid)
                });
                for (const id of jid) {
                    if (isJidGroup(id)) {
                        try {
                            const groupData = (cachedGroupMetadata ? await cachedGroupMetadata(id) : null) || await groupMetadata(id);
                            for (const participant of groupData.participants) {
                                if (allUsers.has(participant.id))
                                    continue;
                                allUsers.add(participant.id);
                            }
                        }
                        catch (error) {
                            logger.error(`Error getting metadata group from ${id}: ${error}`);
                        }
                    }
                    else if (!allUsers.has(id)) {
                        allUsers.add(id);
                    }
                }
                await relayMessage('status@broadcast', fullMsg.message, {
                    messageId: fullMsg.key.id,
                    statusJidList: Array.from(allUsers),
                    nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata,
                    additionalNodes: [
                        {
                            tag: 'meta',
                            attrs: {},
                            content: [
                                {
                                    tag: 'mentioned_users',
                                    attrs: {},
                                    content: jid.map(id => ({
                                        tag: 'to',
                                        attrs: { jid: id },
                                        content: undefined
                                    }))
                                }
                            ]
                        }
                    ]
                });
                if (config.emitOwnEvents) {
                    process.nextTick(async () => {
                        await messageMutex.mutex(() => upsertMessage(fullMsg, 'append'));
                    });
                }
                for (const id of jid) {
                    const isGroup = isJidGroup(id);
                    const mentionMsg = generateWAMessageFromContent(id, {
                        messageContextInfo: {
                            messageSecret: randomBytes(32)
                        },
                        ...makeStatusMentionMessage({ key: fullMsg.key, group: isGroup })
                    }, {
                        userJid
                    });
                    await relayMessage(id, mentionMsg.message, {
                        nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata,
                        additionalNodes: [
                            {
                                tag: 'meta',
                                attrs: isGroup ?
                                    { is_group_status_mention: 'true' } :
                                    { is_status_mention: 'true' },
                                content: undefined
                            }
                        ]
                    });
                    if (config.emitOwnEvents) {
                        process.nextTick(async () => {
                            await messageMutex.mutex(() => upsertMessage(mentionMsg, 'append'));
                        });
                    }
                    await delay(delayMs);
                }
                return fullMsg;
            }
            else if ('disappearingMessagesInChat' in content && isJidGroup(jid)) {
                const { disappearingMessagesInChat } = content;
                const value = typeof disappearingMessagesInChat === 'boolean'
                    ? disappearingMessagesInChat
                        ? WA_DEFAULT_EPHEMERAL
                        : 0
                    : disappearingMessagesInChat;
                await groupToggleEphemeral(jid, value);
            }
            else {
                const isPollMsg = 'poll' in content && !!content.poll;
                const isQuizMsg = isPollMsg && !!content.poll.pollType;
                const isPhotoPollMsg = isPollMsg && Array.isArray(content.poll.values) && content.poll.values.some(value => value && typeof value === 'object' && value.image);
                const pollOptionImages = [];
                if (isPhotoPollMsg) {
                    const preparedValues = [];
                    for (const value of content.poll.values) {
                        if (typeof value === 'string' || !value?.image) {
                            preparedValues.push(value);
                            continue;
                        }
                        const prepared = await prepareWAMessageMedia({ image: value.image }, {
                            logger,
                            upload: waUploadToServer,
                            mediaCache: config.mediaCache,
                            options: config.options,
                            jid
                        });
                        preparedValues.push({
                            name: value.name,
                            optionHash: getPollOptionHash(value.name, prepared.imageMessage?.fileSha256)
                        });
                        pollOptionImages.push({ content: prepared });
                    }
                    content = { ...content, poll: { ...content.poll, values: preparedValues } };
                }
                const fullMsg = await generateWAMessage(jid, content, {
                    logger,
                    userJid,
                    getUrlInfo: text => getUrlInfo(text, {
                        thumbnailWidth: linkPreviewImageThumbnailWidth,
                        fetchOpts: {
                            timeout: 3000,
                            ...(httpRequestOptions || {})
                        },
                        logger,
                        uploadImage: generateHighQualityLinkPreview ? waUploadToServer : undefined
                    }),

                    getProfilePicUrl: sock.profilePictureUrl,
                    getCallLink: sock.createCallLink,
                    upload: waUploadToServer,
                    mediaCache: config.mediaCache,
                    options: config.options,
                    ...options,
                    messageId: generateMessageIDV2(userJid)
                });
                const isNewsletter = isJidNewsletter(jid);
                const isEventMsg = 'event' in content && !!content.event;
                const isDeleteMsg = 'delete' in content && !!content.delete;
                const isEditMsg = 'edit' in content && !!content.edit;
                const isPinMsg = 'pin' in content && !!content.pin;
                const isKeepMsg = 'keep' in content && !!content.keep;
                const isPollResultMsg = 'pollResult' in content && !!content.pollResult;
                const isAiMsg = 'ai' in content && !!content.ai;
                const isNeedBizAttrs = 'secureMetaServiceLabel' in content && !!content.secureMetaServiceLabel;
                const additionalAttributes = options.additionalAttributes || {};
                const additionalNodes = options.additionalNodes || [];

                if (isDeleteMsg || isKeepMsg) {

                    if (isJidGroup(content.delete?.remoteJid) && !content.delete?.fromMe) {
                        additionalAttributes.edit = '8';
                    }
                    else {
                        additionalAttributes.edit = '7';
                    }
                }
                else if (isEditMsg) {
                    additionalAttributes.edit = isNewsletter ? '3' : '1';
                }
                else if (isPinMsg) {
                    additionalAttributes.edit = '2';
                }
                else if (isPollMsg) {
                    if (!isNewsletter && isQuizMsg) {
                        throw new Boom('Quiz are only allowed for newsletter', { statusCode: 400 });
                    }
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {

                            polltype: isQuizMsg ? 'quiz_creation' : 'creation',
                            contenttype: isPhotoPollMsg ? 'image' : isPollMsg && isNewsletter ? 'text' : undefined
                        },
                        content: undefined
                    });
                }
                else if (isPollResultMsg) {
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {
                            polltype: 'result_snapshot'
                        },
                        content: undefined
                    });
                }
                else if (isEventMsg) {
                    additionalNodes.push({
                        tag: 'meta',
                        attrs: {
                            event_type: 'creation'
                        },
                        content: undefined
                    });
                }

                else if (isAiMsg) {
                    if (!(isPnUser(jid) || isLidUser(jid))) {
                        throw new Boom('AI icon on message are only allowed in private chat', { statusCode: 400 });
                    }
                    if ('messageContextInfo' in fullMsg.message && !!fullMsg.message.messageContextInfo) {
                        fullMsg.message.messageContextInfo.supportPayload = BIZ_BOT_SUPPORT_PAYLOAD;
                    }
                    ;
                    additionalNodes.push({
                        tag: 'bot',
                        attrs: {
                            biz_bot: '1'
                        },
                        content: undefined
                    });
                    delete content.ai;
                }
                await relayMessage(jid, fullMsg.message, {
                    messageId: fullMsg.key.id,
                    useCachedGroupMetadata: options.useCachedGroupMetadata,
                    addBizAttributes: isNeedBizAttrs,
                    statusJidList: options.statusJidList,
                    additionalAttributes,
                    additionalNodes,
                    nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata
                });
                if (config.emitOwnEvents) {
                    process.nextTick(async () => {
                        await messageMutex.mutex(() => upsertMessage(fullMsg, 'append'));
                    });
                }
                if (pollOptionImages.length) {
                    for (const optionImage of pollOptionImages) {
                        const optionMsg = generateWAMessageFromContent(jid, {
                            pollCreationOptionImageMessage: { message: optionImage.content },
                            messageContextInfo: {
                                messageAssociation: {
                                    parentMessageKey: fullMsg.key,
                                    associationType: AssociationType.MEDIA_POLL
                                }
                            }
                        }, { userJid, messageId: generateMessageIDV2(userJid) });
                        await relayMessage(jid, optionMsg.message, {
                            messageId: optionMsg.key.id,
                            useCachedGroupMetadata: options.useCachedGroupMetadata,
                            statusJidList: options.statusJidList,
                            additionalAttributes,
                            nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata,
                            additionalNodes: [{
                                tag: 'meta',
                                attrs: { message_association_type: 'media_poll' },
                                content: undefined
                            }]
                        });
                    }
                }
                if ('album' in content) {
                    const { delayMs = 1500 } = options;
                    await delay(delayMs);
                    for (const albumMedia of content.album) {
                        const albumMsg = await generateWAMessage(jid, albumMedia, {
                            logger,
                            userJid,
                            upload: waUploadToServer,
                            mediaCache: config.mediaCache,
                            options: config.options,
                            ...options,
                            messageId: generateMessageIDV2(userJid)
                        });
                        if (!hasValidAlbumMedia(normalizeMessageContent(albumMsg.message))) {
                            throw new Boom('Invalid message type for album', { statusCode: 400 });
                        }
                        albumMsg.message.messageContextInfo ||= {};
                        albumMsg.message.messageContextInfo.messageAssociation = {
                            parentMessageKey: fullMsg.key,
                            associationType: AssociationType.MEDIA_ALBUM
                        };
                        await relayMessage(jid, albumMsg.message, {
                            messageId: albumMsg.key.id,
                            useCachedGroupMetadata: options.useCachedGroupMetadata,
                            addBizAttributes: isNeedBizAttrs,
                            statusJidList: options.statusJidList,
                            additionalAttributes,
                            additionalNodes,
                            nativeFlowName: options.nativeFlowName,
            nativeFlowMetadata: options.nativeFlowMetadata
                        });
                        if (config.emitOwnEvents) {
                            process.nextTick(async () => {
                                await messageMutex.mutex(() => upsertMessage(albumMsg, 'append'));
                            });
                        }
                        await delay(delayMs);
                    }
                }
                return fullMsg;
            }
        }
    };
};

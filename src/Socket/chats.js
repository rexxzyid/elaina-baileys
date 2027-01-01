/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { TTLCache } from '../internal/ttl-cache.js';
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { DEFAULT_CACHE_TTLS, HISTORY_SYNC_PAUSED_TIMEOUT_MS, PROCESSABLE_HISTORY_TYPES } from '../Defaults/index.js';
import { ALL_WA_PATCH_NAMES, SPAM_FLOWS } from '../Types/index.js';
import { SyncState } from '../Types/State.js';
import { chatModificationToAppPatch, decodePatches, decodeSyncdSnapshot, encodeSyncdPatch, ensureLTHashStateVersion, extractSyncdPatches, generateProfilePicture, getHistoryMsg, isAppStateSyncIrrecoverable, isMissingKeyError, MAX_SYNC_ATTEMPTS, newLTHashState, processSyncAction } from '../public-api.js';
import { makeMutex } from '../internal/mutex.js';
import processMessage from '../messages/process.js';
import { createAppStateVersionSaver, emitAppStateMutationsThenSave, getHistoryStage, hasProcessedHistoryMessage, markHistoryStagePaused, recordHistoryChunk } from '../chat/sync-progress.js';
import { buildTcTokenFromJid } from '../protocol/tc-token.js';
import { isUsernamePin, stripUsernamePrefix, validateUsername } from '../username/index.js';
import { executeWMexQuery as genericExecuteWMexQuery } from './mex.js';
import { buildContactDiscoveryInput, buildContactsDeltaSyncInput, buildGroupEmailInviteRemindInput, buildGroupEmailInvitesCreateInput, buildGroupEmailInvitesQueryInput, buildMembershipApprovalRequestsVariables, buildMembershipFormVariables, parseOrgMemberPnLidChange } from './mex-jobs.js';
import { buildSharableEventCreateInput, buildSharableEventGetInput, buildSharableEventIdInput, buildSharableEventInvitationsInput, buildSharableEventInviteLinkInput, buildSharableEventListInput, buildSharableEventPlaceSearchInput, buildSharableEventReconcileInput, buildSharableEventRsvpInput, buildSharableEventUpdateInput } from './sharable-events.js';
import { QueryIds, XWAPaths } from '../Types/Mex.js';
import { getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isJidGroup, isLidUser, isPnUser, jidDecode, jidNormalizedUser, reduceBinaryNodeToDictionary, S_WHATSAPP_NET } from '../WABinary/index.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { makeSocket } from './socket.js';
export const buildProfilePictureQueryContent = (type, tcTokenContent) => {
    const picture = { tag: 'picture', attrs: { type, query: 'url' } };
    if (tcTokenContent?.length) {
        picture.content = tcTokenContent;
    }
    return [picture];
};
export const buildSpamListNode = (jid, options = {}) => {
    if (typeof jid !== 'string' || !jid.includes('@')) {
        throw new Boom(`${JSON.stringify(jid)} is not a jid to report`, { statusCode: 400, data: { jid } });
    }
    const flow = options.flow ?? SPAM_FLOWS.OverflowMenuReport;
    if (typeof flow !== 'string' || !flow.length) {
        throw new Boom('spam flow must be a non-empty string, see SPAM_FLOWS', { statusCode: 400, data: { flow } });
    }
    const attrs = {
        jid: isJidGroup(jid) ? jid : jidNormalizedUser(jid),
        spam_flow: flow
    };
    if (options.source) {
        attrs.source = jidNormalizedUser(options.source);
    }
    if (options.subject) {
        attrs.subject = options.subject;
    }
    if (typeof options.isKnownChat === 'boolean') {
        attrs.is_known_chat = options.isKnownChat ? 'true' : 'false';
    }
    return { tag: 'spam_list', attrs };
};
export const readSpamReportResult = (sent, result) => {
    const error = getBinaryNodeChild(result, 'error');
    if (error) {
        throw new Boom('reportSpam was rejected by the server', {
            statusCode: Number(error.attrs?.code) || 400,
            data: { jid: sent.attrs.jid, flow: sent.attrs.spam_flow, text: error.attrs?.text }
        });
    }
    return {
        jid: sent.attrs.jid,
        flow: sent.attrs.spam_flow,
        reported: true,
        node: result
    };
};
export const makeChatsSocket = (config) => {
    const { logger, markOnlineOnConnect, fireInitQueries, appStateMacVerification, shouldIgnoreJid, shouldSyncHistoryMessage, getMessage } = config;
    const downloadOptions = config.fetchAgent ? { ...config.options, agent: config.fetchAgent } : config.options;
    const sock = makeSocket(config);
    const { ev, ws, authState, generateMessageTag, sendNode, query, signalRepository, onUnexpectedError, sendUnifiedSession, registerSocketEndHandler } = sock;
    const getLIDForPN = signalRepository.lidMapping.getLIDForPN.bind(signalRepository.lidMapping);
    let privacySettings;

    const serverProps = {

        privacyTokenOn1to1: true,

        profilePicPrivacyToken: true,

        lidTrustedTokenIssueToLid: false,

        groupCallMaxParticipants: 32
    };
    let lastServerProps = { ...(authState?.creds?.serverProps || {}) };
    let syncState = SyncState.Connecting;

    const messageMutex = makeMutex();

    const receiptMutex = makeMutex();

    const appStatePatchMutex = makeMutex();

    const notificationMutex = makeMutex();

    let awaitingSyncTimeout;

    const historySyncStatus = {
        initialBootstrapComplete: false,
        recentSyncComplete: false
    };
    let historySyncPausedTimeout;
    const restoreHistorySyncStatus = () => {
        historySyncStatus.initialBootstrapComplete = !!getHistoryStage(authState.creds.historySyncProgress, proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP)?.complete;
        historySyncStatus.recentSyncComplete = !!getHistoryStage(authState.creds.historySyncProgress, proto.HistorySync.HistorySyncType.RECENT)?.complete;
    };
    const armHistorySyncPausedTimer = () => {
        clearTimeout(historySyncPausedTimeout);
        historySyncPausedTimeout = setTimeout(() => {
            historySyncPausedTimeout = undefined;
            if (historySyncStatus.recentSyncComplete) {
                return;
            }
            const { progress, changed } = markHistoryStagePaused(authState.creds.historySyncProgress, proto.HistorySync.HistorySyncType.RECENT);
            historySyncStatus.recentSyncComplete = true;
            ev.emit('messaging-history.status', {
                syncType: proto.HistorySync.HistorySyncType.RECENT,
                status: 'paused',
                explicit: false
            });
            if (changed) {
                ev.emit('creds.update', { historySyncProgress: progress });
            }
        }, HISTORY_SYNC_PAUSED_TIMEOUT_MS);
    };
    const resumeHistorySyncPausedTimer = () => {
        const recentStage = getHistoryStage(authState.creds.historySyncProgress, proto.HistorySync.HistorySyncType.RECENT);
        if (recentStage && !recentStage.complete && (recentStage.progress > 0 || recentStage.chunks.length)) {
            armHistorySyncPausedTimer();
        }
        else {
            clearTimeout(historySyncPausedTimeout);
            historySyncPausedTimeout = undefined;
        }
    };
    restoreHistorySyncStatus();
    const appStateVersionSaver = createAppStateVersionSaver({
        isBuffering: () => ev.isBuffering(),
        saveVersion: (name, state) => authState.keys.set({ 'app-state-sync-version': { [name]: state } }),
        onError: (error, name) => logger.warn({ error, name }, 'failed to save app state version after emitting mutations, will retry')
    });

    const blockedCollections = new Set();
    const placeholderResendCache = config.placeholderResendCache ||
        new TTLCache({ stdTTL: DEFAULT_CACHE_TTLS.MSG_RETRY });

    const getAppStateSyncKey = async (keyId) => {
        const { [keyId]: key } = await authState.keys.get('app-state-sync-key', [keyId]);
        return key;
    };
    const fetchPrivacySettings = async (force = false) => {
        if (!privacySettings || force) {
            const { content } = await query({
                tag: 'iq',
                attrs: {
                    xmlns: 'privacy',
                    to: S_WHATSAPP_NET,
                    type: 'get'
                },
                content: [{ tag: 'privacy', attrs: {} }]
            });
            privacySettings = reduceBinaryNodeToDictionary(content?.[0], 'category');
        }
        return privacySettings;
    };

    const privacyQuery = async (name, value) => {
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'privacy',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'privacy',
                    attrs: {},
                    content: [
                        {
                            tag: 'category',
                            attrs: { name, value }
                        }
                    ]
                }
            ]
        });
    };
    const updateMessagesPrivacy = async (value) => {
        await privacyQuery('messages', value);
    };
    const updateCallPrivacy = async (value) => {
        await privacyQuery('calladd', value);
    };
    const updateLastSeenPrivacy = async (value) => {
        await privacyQuery('last', value);
    };
    const updateOnlinePrivacy = async (value) => {
        await privacyQuery('online', value);
    };
    const updateProfilePicturePrivacy = async (value) => {
        await privacyQuery('profile', value);
    };
    const updateStatusPrivacy = async (value) => {
        await privacyQuery('status', value);
    };
    const updateReadReceiptsPrivacy = async (value) => {
        await privacyQuery('readreceipts', value);
    };
    const updateGroupsAddPrivacy = async (value) => {
        await privacyQuery('groupadd', value);
    };
    const updateDefaultDisappearingMode = async (duration) => {
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'disappearing_mode',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'disappearing_mode',
                    attrs: {
                        duration: duration.toString()
                    }
                }
            ]
        });
    };
    const getBotListV2 = async () => {
        const resp = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'bot',
                to: S_WHATSAPP_NET,
                type: 'get'
            },
            content: [
                {
                    tag: 'bot',
                    attrs: {
                        v: '2'
                    }
                }
            ]
        });
        const botNode = getBinaryNodeChild(resp, 'bot');
        const botList = [];
        for (const section of getBinaryNodeChildren(botNode, 'section')) {
            if (section.attrs.type === 'all') {
                for (const bot of getBinaryNodeChildren(section, 'bot')) {
                    botList.push({
                        jid: bot.attrs.jid,
                        personaId: bot.attrs['persona_id']
                    });
                }
            }
        }
        return botList;
    };
    const fetchStatus = async (...jids) => {
        const usyncQuery = new USyncQuery().withStatusProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        if (result) {
            return result.list;
        }
    };
    const fetchDisappearingDuration = async (...jids) => {
        const usyncQuery = new USyncQuery().withDisappearingModeProtocol();
        for (const jid of jids) {
            usyncQuery.withUser(new USyncUser().withId(jid));
        }
        const result = await sock.executeUSyncQuery(usyncQuery);
        if (result) {
            return result.list;
        }
    };

    const findUserId = async (pnLid) => {
        const normalizedJid = jidNormalizedUser(pnLid);
        const userId = {
            lid: undefined,
            phoneNumber: undefined
        };
        if (isPnUser(normalizedJid) || isHostedPnUser(normalizedJid)) {
            userId.phoneNumber = normalizedJid;
            userId.lid = jidNormalizedUser((await signalRepository.lidMapping.getLIDsForPNs([normalizedJid]))?.[0]?.lid);
        }
        else if (isLidUser(normalizedJid) || isHostedLidUser(normalizedJid)) {
            userId.lid = normalizedJid;
            userId.phoneNumber = jidNormalizedUser((await signalRepository.lidMapping.getPNsForLIDs([normalizedJid]))?.[0]?.pn);
        }
        else {
            throw new Boom('Invalid id input to find user ids', { statusCode: 400 });
        }
        return userId;
    };

    const updateProfilePicture = async (jid, content, dimensions) => {
        let targetJid;
        if (!jid) {
            throw new Boom('Illegal no-jid profile update. Please specify either your ID or the ID of the chat you wish to update');
        }
        if (jidNormalizedUser(jid) !== jidNormalizedUser(authState.creds.me.id)) {
            targetJid = jidNormalizedUser(jid);
        }
        else {
            targetJid = undefined;
        }
        const { img } = await generateProfilePicture(content, dimensions);
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:profile:picture',
                ...(targetJid ? { target: targetJid } : {})
            },
            content: [
                {
                    tag: 'picture',
                    attrs: { type: 'image' },
                    content: img
                }
            ]
        });
    };

    const removeProfilePicture = async (jid) => {
        let targetJid;
        if (!jid) {
            throw new Boom('Illegal no-jid profile update. Please specify either your ID or the ID of the chat you wish to update');
        }
        if (jidNormalizedUser(jid) !== jidNormalizedUser(authState.creds.me.id)) {
            targetJid = jidNormalizedUser(jid);
        }
        else {
            targetJid = undefined;
        }
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:profile:picture',
                ...(targetJid ? { target: targetJid } : {})
            }
        });
    };

    const updateProfileStatus = async (status) => {
        const text = status === '' ? null : status;
        const result = await updateTextStatus(status, { ephemeralDurationSec: text === null ? 0 : -1 });
        if (result?.result !== 'SUCCESS') {
            throw new Boom('Failed to update profile status', { statusCode: 400, data: result });
        }
    };
    const updateProfileName = async (name) => {
        await chatModify({ pushNameSetting: name }, '');
    };
    const executeWMexQuery = (variables, queryId, dataPath) => {
        return genericExecuteWMexQuery(variables, queryId, dataPath, query, generateMessageTag);
    };
    const getUsername = async () => {
        const response = await executeWMexQuery({}, QueryIds.USERNAME_GET, XWAPaths.xwa2_username_get);
        const info = response?.username_info;
        return {
            username: info?.username ?? null,
            state: info?.state ?? null,
            pin: isUsernamePin(info?.pin) ? info.pin : null
        };
    };
    const assertUsername = (username) => {
        const value = stripUsernamePrefix(username);
        const { isValid, errorType } = validateUsername(value);
        if (!isValid) {
            throw new Boom(`username is not accepted by WhatsApp: ${errorType}`, { statusCode: 400, data: { username: value, errorType } });
        }
        return value;
    };
    const setUsername = async (username, options = {}) => {
        const variables = username
            ? {
                input: assertUsername(username),
                reserved: options.reserved ?? false,
                session_id: options.sessionId ?? generateMessageTag(),
                source: options.source ?? 'USER_INPUT'
            }
            : {};
        const response = await executeWMexQuery(variables, QueryIds.USERNAME_SET, XWAPaths.xwa2_username_set);
        return response?.result === 'SUCCESS';
    };
    const removeUsername = async () => {
        return setUsername(undefined);
    };
    const checkUsernameAvailability = async (username, options = {}) => {
        const response = await executeWMexQuery({
            input: assertUsername(username),
            session_id: options.sessionId ?? generateMessageTag(),
            source: options.source ?? 'USER_INPUT'
        }, QueryIds.USERNAME_CHECK, XWAPaths.xwa2_username_check);
        return {
            available: response?.result === 'SUCCESS',
            suggestions: response?.suggestions ?? [],
            response
        };
    };
    const setUsernamePin = async (pin) => {
        const value = String(pin ?? '');
        if (!isUsernamePin(value)) {
            throw new Boom('username pin must be exactly 4 digits', { statusCode: 400, data: { pin: value } });
        }
        const response = await executeWMexQuery({ pin: value }, QueryIds.USERNAME_PIN_SET, XWAPaths.xwa2_username_pin_set);
        return response?.result === 'SUCCESS';
    };
    const removeUsernamePin = async () => {
        const response = await executeWMexQuery({}, QueryIds.USERNAME_PIN_SET, XWAPaths.xwa2_username_pin_set);
        return response?.result === 'SUCCESS';
    };
    const updateTextStatus = async (text, options = {}) => {
        const input = {
            text: text === '' ? null : text ?? null,
            ephemeral_duration_sec: options.ephemeralDurationSec ?? 0
        };
        if (options.emoji) {
            input.emoji = { content: options.emoji };
        }
        return executeWMexQuery({ input }, QueryIds.UPDATE_TEXT_STATUS, XWAPaths.xwa2_update_text_status);
    };
    const fetchTextStatus = async (jids) => {
        const list = (Array.isArray(jids) ? jids : [jids]).map(jid => ({ jid: jidNormalizedUser(jid) }));
        return executeWMexQuery({ input: list }, QueryIds.TEXT_STATUS_LIST, XWAPaths.xwa2_text_status_list);
    };
    const contactDiscovery = async (contacts, options = {}) => {
        const input = buildContactDiscoveryInput(contacts, options.context);
        return executeWMexQuery({ input }, QueryIds.CONTACT_DISCOVERY, XWAPaths.xwa2_contact_discovery);
    };
    const contactsDeltaSync = async (options = {}) => {
        const input = buildContactsDeltaSyncInput(options);
        return executeWMexQuery({ input }, QueryIds.CONTACTS_DELTA_SYNC, XWAPaths.xwa2_contacts_delta_sync);
    };
    const fetchMembershipApprovalRequests = async (groupId, options = {}) => {
        const variables = buildMembershipApprovalRequestsVariables(groupId, options);
        const response = await executeWMexQuery(variables, QueryIds.GROUP_MEMBERSHIP_APPROVAL_REQUESTS, XWAPaths.xwa2_group_query_by_id);
        return response?.membership_approval_requests?.edges ?? [];
    };
    const fetchGroupMembershipFormForJoin = async (surface) => {
        const { queryId, variables } = buildMembershipFormVariables(surface);
        return executeWMexQuery(variables, queryId, XWAPaths.xwa2_group_query_by_id);
    };
    const createGroupEmailInvites = async (groupId, emails) => {
        return executeWMexQuery({ input: buildGroupEmailInvitesCreateInput(groupId, emails) }, QueryIds.GROUP_EMAIL_INVITES_CREATE, XWAPaths.xwa2_group_create_email_invites);
    };
    const fetchGroupEmailInvites = async (groupId) => {
        return executeWMexQuery({ input: buildGroupEmailInvitesQueryInput(groupId) }, QueryIds.GROUP_EMAIL_INVITES_QUERY, XWAPaths.xwa2_group_query_email_invites);
    };
    const remindGroupEmailInvite = async (groupId, inviteId) => {
        return executeWMexQuery({ input: buildGroupEmailInviteRemindInput(groupId, inviteId) }, QueryIds.GROUP_EMAIL_INVITES_REMIND, XWAPaths.xwa2_group_remind_email_invite);
    };
    const handleOrgMemberPnLidChange = (notification) => parseOrgMemberPnLidChange(notification);
    const getSharableEvent = async (eventId, options = {}) => {
        return executeWMexQuery({ input: buildSharableEventGetInput(eventId, options) }, QueryIds.SHARABLE_EVENT_GET, 'xwa_event_get');
    };
    const listSharableEvents = async (options = {}) => {
        return executeWMexQuery({ input: buildSharableEventListInput(options) }, QueryIds.SHARABLE_EVENT_LIST, 'xwa_event_list');
    };
    const createSharableEvent = async (input = {}) => {
        return executeWMexQuery({ input: buildSharableEventCreateInput(input) }, QueryIds.SHARABLE_EVENT_CREATE, 'xwa_event_create');
    };
    const updateSharableEvent = async (input = {}) => {
        return executeWMexQuery({ input: buildSharableEventUpdateInput(input) }, QueryIds.SHARABLE_EVENT_UPDATE, 'xwa_event_update');
    };
    const deleteSharableEvent = async (eventId) => {
        const response = await executeWMexQuery({ input: buildSharableEventIdInput(eventId) }, QueryIds.SHARABLE_EVENT_DELETE, 'xwa_event_delete');
        return response?.success === true;
    };
    const leaveSharableEvent = async (eventId) => {
        const response = await executeWMexQuery({ input: buildSharableEventIdInput(eventId) }, QueryIds.SHARABLE_EVENT_LEAVE, 'xwa_event_remove_self_invitation');
        return response?.success === true;
    };
    const joinSharableEventViaLink = async (linkToken, rsvp = 'going', extraGuestCount) => {
        return executeWMexQuery({ input: { link_token: linkToken, ...buildSharableEventRsvpInput(rsvp, extraGuestCount) } }, QueryIds.SHARABLE_EVENT_JOIN_VIA_LINK, 'xwa_event_join_via_link');
    };
    const updateSharableEventRsvp = async (eventId, rsvp = 'going', extraGuestCount) => {
        return executeWMexQuery({ input: { event_id: eventId, ...buildSharableEventRsvpInput(rsvp, extraGuestCount) } }, QueryIds.SHARABLE_EVENT_UPDATE_RSVP, 'event_update_rsvp');
    };
    const getOrCreateSharableEventInviteLink = async (eventId, pushname = '') => {
        const response = await executeWMexQuery({ input: buildSharableEventInviteLinkInput(eventId, pushname) }, QueryIds.SHARABLE_EVENT_INVITE_LINK_GET, 'xwa_event_get_or_create_invite_link');
        return { linkToken: response?.link_token ?? null };
    };
    const rotateSharableEventInviteLink = async (eventId, pushname = '') => {
        const response = await executeWMexQuery({ input: buildSharableEventInviteLinkInput(eventId, pushname) }, QueryIds.SHARABLE_EVENT_INVITE_LINK_ROTATE, 'xwa_event_rotate_invite_link');
        return { linkToken: response?.link_token ?? null };
    };
    const invalidateSharableEventInviteLink = async (eventId) => {
        const response = await executeWMexQuery({ input: buildSharableEventIdInput(eventId) }, QueryIds.SHARABLE_EVENT_INVITE_LINK_INVALIDATE, 'xwa_event_invalidate_invite_link');
        return response?.success === true;
    };
    const addSharableEventInvitations = async (eventId, userIds) => {
        return executeWMexQuery({ input: buildSharableEventInvitationsInput(eventId, userIds) }, QueryIds.SHARABLE_EVENT_ADD_INVITATIONS, 'event_add_invitations');
    };
    const removeSharableEventInvitations = async (eventId, userIds) => {
        return executeWMexQuery({ input: buildSharableEventInvitationsInput(eventId, userIds) }, QueryIds.SHARABLE_EVENT_REMOVE_INVITATIONS, 'xwa_event_remove_invitations');
    };
    const previewSharableEventLink = async (linkToken) => {
        return executeWMexQuery({ input: { link_token: linkToken } }, QueryIds.SHARABLE_EVENT_LINK_PREVIEW, 'xwa_event_get_link_preview');
    };
    const listSharableEventPresetCovers = async () => {
        return executeWMexQuery({ input: {} }, QueryIds.SHARABLE_EVENT_PRESET_COVERS, 'xwa_event_list_preset_cover_images');
    };
    const searchSharableEventPlaces = async (query, center) => {
        return executeWMexQuery({ input: buildSharableEventPlaceSearchInput(query, center) }, QueryIds.SHARABLE_EVENT_PLACE_SEARCH, 'whatsapp_maps_typeahead');
    };
    const validateSharableEventIds = async (eventIds) => {
        return executeWMexQuery({ input: buildSharableEventReconcileInput(eventIds) }, QueryIds.SHARABLE_EVENT_RECONCILE, 'xwa_event_validate_cached_event_ids');
    };
    const fetchAbout = async (jid) => {
        const normalized = jidNormalizedUser(jid);
        const usyncQuery = new USyncQuery().withStatusProtocol();
        usyncQuery.withUser(new USyncUser().withId(normalized));
        const response = await sock.executeUSyncQuery(usyncQuery);
        const entry = response?.list?.find(item => item.id === normalized) ?? response?.list?.[0];
        return {
            jid: normalized,
            status: entry?.status?.status ?? null,
            response
        };
    };
    const fetchUserNotices = async (since = 0) => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'tos',
                id: generateMessageTag()
            },
            content: [{ tag: 'get_user_disclosures', attrs: { t: String(since) } }]
        });
        const notices = [];
        for (const node of getBinaryNodeChildren(result, 'notice')) {
            notices.push({
                id: node.attrs.id,
                stage: node.attrs.stage,
                t: node.attrs.t,
                version: node.attrs.version,
                type: node.attrs.type
            });
        }
        return notices;
    };
    const updateUserNoticeStage = async (noticeId, stage) => {
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'tos',
                id: generateMessageTag()
            },
            content: [{ tag: 'notice', attrs: { id: String(noticeId), stage: String(stage) } }]
        });
    };
    const fetchOptOutList = async (options = {}) => {
        const attrs = {
            to: S_WHATSAPP_NET,
            type: 'get',
            xmlns: 'optoutlist',
            id: generateMessageTag()
        };
        if (options.category) {
            attrs.category = options.category;
        }
        const content = options.dhash ? [{ tag: 'item', attrs: { dhash: options.dhash } }] : undefined;
        const result = await query({ tag: 'iq', attrs, content });
        return getBinaryNodeChildren(result, 'item').map(node => node.attrs);
    };
    const updateOptOut = async ({ jid, category, action, dhash, reason, entryPoint, signupId, duration }) => {
        const attrs = {
            jid: jidNormalizedUser(jid),
            category,
            action
        };
        if (dhash)
            attrs.dhash = dhash;
        if (reason)
            attrs.reason = reason;
        if (entryPoint)
            attrs.entry_point = entryPoint;
        if (signupId)
            attrs.signup_id = signupId;
        if (duration !== undefined && duration !== null)
            attrs.duration = String(duration);
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'optoutlist',
                id: generateMessageTag()
            },
            content: [{ tag: 'item', attrs }]
        });
    };
    const fetchPushSettings = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'urn:xmpp:whatsapp:push',
                id: generateMessageTag()
            },
            content: [{ tag: 'settings', attrs: {} }]
        });
        return getBinaryNodeChild(result, 'settings')?.attrs ?? {};
    };
    const fetchServerLinkPreview = async (url) => {
        return executeWMexQuery({ input: { url } }, QueryIds.PLAINTEXT_LINK_PREVIEW, XWAPaths.xwa2_newsletter_link_preview);
    };
    const fetchBlocklist = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'blocklist',
                to: S_WHATSAPP_NET,
                type: 'get'
            }
        });
        const listNode = getBinaryNodeChild(result, 'list');
        const blocklist = getBinaryNodeChildren(listNode, 'item').map(n => n.attrs.jid);
        ev.emit('blocklist.set', { blocklist: blocklist.filter(jid => !!jid) });
        return blocklist;
    };
    const updateBlockStatus = async (jid, action) => {
        const normalizedJid = jidNormalizedUser(jid);
        let lid;
        let pn_jid;
        if (isLidUser(normalizedJid) || isHostedLidUser(normalizedJid)) {
            lid = normalizedJid;
            if (action === 'block') {
                const pn = (await findUserId(normalizedJid)).phoneNumber;
                if (!pn) {
                    throw new Boom(`Unable to resolve PN JID for LID: ${jid}`, { statusCode: 400 });
                }
                pn_jid = jidNormalizedUser(pn);
            }
        }
        else if (isPnUser(normalizedJid) || isHostedPnUser(normalizedJid)) {
            const mapped = (await findUserId(normalizedJid)).lid;
            if (!mapped) {
                throw new Boom(`Unable to resolve LID for PN JID: ${jid}`, { statusCode: 400 });
            }
            lid = mapped;
            if (action === 'block') {
                pn_jid = jidNormalizedUser(normalizedJid);
            }
        }
        else {
            throw new Boom(`Invalid jid: ${jid}`, { statusCode: 400 });
        }
        const itemAttrs = {
            action,
            jid: lid
        };
        if (action === 'block') {
            if (!pn_jid) {
                throw new Boom(`pn_jid required for block: ${jid}`, { statusCode: 400 });
            }
            itemAttrs.pn_jid = pn_jid;
        }
        await query({
            tag: 'iq',
            attrs: {
                xmlns: 'blocklist',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [
                {
                    tag: 'item',
                    attrs: itemAttrs
                }
            ]
        });
    };
    const reportSpam = async (jid, options = {}) => {
        const node = buildSpamListNode(jid, options);
        const result = await query({
            tag: 'iq',
            attrs: {
                xmlns: 'spam',
                to: S_WHATSAPP_NET,
                type: 'set'
            },
            content: [node]
        });
        return readSpamReportResult(node, result);
    };
    const getBusinessProfile = async (jid) => {
        const results = await query({
            tag: 'iq',
            attrs: {
                to: 's.whatsapp.net',
                xmlns: 'w:biz',
                type: 'get'
            },
            content: [
                {
                    tag: 'business_profile',
                    attrs: { v: '244' },
                    content: [
                        {
                            tag: 'profile',
                            attrs: { jid }
                        }
                    ]
                }
            ]
        });
        const profileNode = getBinaryNodeChild(results, 'business_profile');
        const profiles = getBinaryNodeChild(profileNode, 'profile');
        if (profiles) {
            const address = getBinaryNodeChild(profiles, 'address');
            const description = getBinaryNodeChild(profiles, 'description');
            const website = getBinaryNodeChild(profiles, 'website');
            const email = getBinaryNodeChild(profiles, 'email');
            const category = getBinaryNodeChild(getBinaryNodeChild(profiles, 'categories'), 'category');
            const businessHours = getBinaryNodeChild(profiles, 'business_hours');
            const businessHoursConfig = businessHours
                ? getBinaryNodeChildren(businessHours, 'business_hours_config')
                : undefined;
            const websiteStr = website?.content?.toString();
            return {
                wid: profiles.attrs?.jid,
                address: address?.content?.toString(),
                description: description?.content?.toString() || '',
                website: websiteStr ? [websiteStr] : [],
                email: email?.content?.toString(),
                category: category?.content?.toString(),
                business_hours: {
                    timezone: businessHours?.attrs?.timezone,
                    business_config: businessHoursConfig?.map(({ attrs }) => attrs)
                }
            };
        }
    };
    const cleanDirtyBits = async (type, fromTimestamp) => {
        logger.info({ fromTimestamp }, 'clean dirty bits ' + type);
        await sendNode({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'urn:xmpp:whatsapp:dirty',
                id: generateMessageTag()
            },
            content: [
                {
                    tag: 'clean',
                    attrs: {
                        type,
                        ...(fromTimestamp ? { timestamp: fromTimestamp.toString() } : null)
                    }
                }
            ]
        });
    };
    const newAppStateChunkHandler = (isInitialSync) => {
        return {
            onMutation(mutation) {
                processSyncAction(mutation, ev, authState.creds.me, isInitialSync ? { accountSettings: authState.creds.accountSettings } : undefined, logger);
            }
        };
    };
    const resyncAppState = ev.createBufferedFunction(async (collections, isInitialSync) => {
        const appStateSyncKeyCache = new Map();
        const getCachedAppStateSyncKey = async (keyId) => {
            if (appStateSyncKeyCache.has(keyId)) {
                return appStateSyncKeyCache.get(keyId) ?? undefined;
            }
            const key = await getAppStateSyncKey(keyId);
            appStateSyncKeyCache.set(keyId, key ?? null);
            return key;
        };

        const initialVersionMap = {};
        const { onMutation } = newAppStateChunkHandler(isInitialSync);
        await authState.keys.transaction(async () => {
            const collectionsToHandle = new Set(collections);

            const attemptsMap = {};

            const forceSnapshotCollections = new Set();

            while (collectionsToHandle.size) {
                const states = {};
                const nodes = [];
                for (const name of collectionsToHandle) {
                    const result = await authState.keys.get('app-state-sync-version', [name]);
                    let state = appStateVersionSaver.get(name) ?? result[name];
                    if (state) {
                        state = ensureLTHashStateVersion(state);
                        if (typeof initialVersionMap[name] === 'undefined') {
                            initialVersionMap[name] = state.version;
                        }
                    }
                    else {
                        state = newLTHashState();
                    }
                    states[name] = state;
                    const shouldForceSnapshot = forceSnapshotCollections.has(name);
                    if (shouldForceSnapshot) {
                        forceSnapshotCollections.delete(name);
                    }
                    logger.info(`resyncing ${name} from v${state.version}${shouldForceSnapshot ? ' (forcing snapshot)' : ''}`);
                    nodes.push({
                        tag: 'collection',
                        attrs: {
                            name,
                            version: state.version.toString(),

                            return_snapshot: (shouldForceSnapshot || !state.version).toString()
                        }
                    });
                }
                const result = await query({
                    tag: 'iq',
                    attrs: {
                        to: S_WHATSAPP_NET,
                        xmlns: 'w:sync:app:state',
                        type: 'set'
                    },
                    content: [
                        {
                            tag: 'sync',
                            attrs: {},
                            content: nodes
                        }
                    ]
                });

                const decoded = await extractSyncdPatches(result, downloadOptions);
                for (const key in decoded) {
                    const name = key;
                    const { patches, hasMorePatches, snapshot } = decoded[name];
                    try {
                        let pendingState = states[name];
                        const pendingMutationMap = {};
                        if (snapshot) {
                            const { state: newState, mutationMap } = await decodeSyncdSnapshot(name, snapshot, getCachedAppStateSyncKey, initialVersionMap[name], appStateMacVerification.snapshot, logger);
                            pendingState = newState;
                            Object.assign(pendingMutationMap, mutationMap);
                            logger.info(`restored state of ${name} from snapshot to v${newState.version} with mutations`);
                        }

                        if (patches.length) {
                            const { state: newState, mutationMap } = await decodePatches(name, patches, pendingState, getCachedAppStateSyncKey, downloadOptions, initialVersionMap[name], logger, appStateMacVerification.patch);
                            pendingState = newState;
                            Object.assign(pendingMutationMap, mutationMap);
                            logger.info(`synced ${name} to v${newState.version}`);
                        }
                        if (snapshot || patches.length) {
                            await emitAppStateMutationsThenSave(pendingMutationMap, onMutation, () => appStateVersionSaver.stage(name, pendingState));
                            states[name] = pendingState;
                            initialVersionMap[name] = Math.max(initialVersionMap[name] ?? 0, pendingState.version);
                        }
                        if (hasMorePatches) {
                            logger.info(`${name} has more patches...`);
                        }
                        else {

                            collectionsToHandle.delete(name);
                        }
                    }
                    catch (error) {
                        attemptsMap[name] = (attemptsMap[name] || 0) + 1;
                        const logData = {
                            name,
                            attempt: attemptsMap[name],
                            version: states[name].version,
                            statusCode: error.output?.statusCode,
                            errorType: error.name,
                            error: error.stack
                        };
                        if (isMissingKeyError(error) && attemptsMap[name] >= MAX_SYNC_ATTEMPTS) {

                            logger.warn(logData, `${name} blocked on missing key from v${states[name].version}, parking after ${attemptsMap[name]} attempts`);
                            blockedCollections.add(name);
                            collectionsToHandle.delete(name);
                        }
                        else if (isMissingKeyError(error)) {

                            logger.info(logData, `${name} blocked on missing key from v${states[name].version}, retrying with snapshot`);
                            forceSnapshotCollections.add(name);
                        }
                        else if (isAppStateSyncIrrecoverable(error, attemptsMap[name])) {
                            logger.warn(logData, `failed to sync ${name} from v${states[name].version}, giving up`);
                            collectionsToHandle.delete(name);
                        }
                        else {
                            logger.info(logData, `failed to sync ${name} from v${states[name].version}, forcing snapshot retry`);

                            forceSnapshotCollections.add(name);
                        }
                    }
                }
            }
        }, authState?.creds?.me?.id || 'resync-app-state');
    });

    const profilePictureUrl = async (jid, type = 'image', timeoutMs = 5000, shouldIncludeTcToken = true) => {

        const normalizedJid = jidNormalizedUser(jid);
        const isUserJid = isPnUser(normalizedJid) || isLidUser(normalizedJid);
        const me = authState.creds.me;
        const isSelf = me && (normalizedJid === jidNormalizedUser(me.id) || (me.lid && normalizedJid === jidNormalizedUser(me.lid)));
        let tcTokenContent;
        if (shouldIncludeTcToken && serverProps.profilePicPrivacyToken && isUserJid && !isSelf) {
            tcTokenContent = await buildTcTokenFromJid({
                authState,
                jid: normalizedJid,
                getLIDForPN
            });
        }
        jid = jidNormalizedUser(jid);
        const result = await query({
            tag: 'iq',
            attrs: {
                target: jid,
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'w:profile:picture'
            },
            content: buildProfilePictureQueryContent(type, tcTokenContent)
        }, timeoutMs);
        const child = getBinaryNodeChild(result, 'picture');
        return child?.attrs?.url;
    };
    const createCallLink = async (type, event, timeoutMs) => {
        const result = await query({
            tag: 'call',
            attrs: {
                id: generateMessageTag(),
                to: '@call'
            },
            content: [
                {
                    tag: 'link_create',
                    attrs: { media: type },
                    content: event ? [{ tag: 'event', attrs: { start_time: String(event.startTime) } }] : undefined
                }
            ]
        }, timeoutMs);
        const child = getBinaryNodeChild(result, 'link_create');
        return child?.attrs?.token;
    };
    const sendPresenceUpdate = async (type, toJid) => {
        const me = authState.creds.me;
        const isAvailableType = type === 'available';
        if (isAvailableType || type === 'unavailable') {
            if (!me.name) {
                logger.warn('no name present, ignoring presence update request...');
                return;
            }
            ev.emit('connection.update', { isOnline: isAvailableType });
            if (isAvailableType) {
                void sendUnifiedSession();
            }
            await sendNode({
                tag: 'presence',
                attrs: {
                    name: me.name.replace(/@/g, ''),
                    type
                }
            });
        }
        else {
            const { server } = jidDecode(toJid);
            const isLid = server === 'lid';
            await sendNode({
                tag: 'chatstate',
                attrs: {
                    from: isLid ? me.lid : me.id,
                    to: toJid
                },
                content: [
                    {
                        tag: type === 'recording' ? 'composing' : type,
                        attrs: type === 'recording' ? { media: 'audio' } : {}
                    }
                ]
            });
        }
    };

    const presenceSubscribe = async (toJid) => {

        let normalizedToJid = jidNormalizedUser(toJid);
        if (isLidUser(normalizedToJid)) {
            const pn = (await signalRepository.lidMapping.getPNsForLIDs([normalizedToJid]))?.[0]?.pn;
            if (pn) {
                normalizedToJid = jidNormalizedUser(pn);
            }
        }
        const isUserJid = isPnUser(normalizedToJid) || isLidUser(normalizedToJid);
        const tcTokenContent = isUserJid
            ? await buildTcTokenFromJid({ authState, jid: normalizedToJid, getLIDForPN })
            : undefined;
        return sendNode({
            tag: 'presence',
            attrs: {
                to: normalizedToJid,
                id: generateMessageTag(),
                type: 'subscribe'
            },
            content: tcTokenContent
        });
    };
    const handlePresenceUpdate = ({ tag, attrs, content }) => {
        let presence;
        const jid = attrs.from;
        const participant = attrs.participant || attrs.from;
        if (shouldIgnoreJid(jid) && jid !== S_WHATSAPP_NET) {
            return;
        }
        if (tag === 'presence') {
            presence = {
                lastKnownPresence: attrs.type === 'unavailable' ? 'unavailable' : 'available',
                lastSeen: attrs.last && attrs.last !== 'deny' ? +attrs.last : undefined,
                groupOnlineCount: attrs.count ? +attrs.count : undefined
            };
        }
        else if (Array.isArray(content)) {
            const [firstChild] = content;
            let type = firstChild.tag;
            if (type === 'paused') {
                type = 'available';
            }
            if (firstChild.attrs?.media === 'audio') {
                type = 'recording';
            }
            presence = { lastKnownPresence: type };
        }
        else {
            logger.error({ tag, attrs, content }, 'recv invalid presence node');
        }
        if (presence) {
            ev.emit('presence.update', { id: jid, presences: { [participant]: presence } });
        }
    };
    const appPatch = async (patchCreate) => {
        const name = patchCreate.type;
        const myAppStateKeyId = authState.creds.myAppStateKeyId;
        if (!myAppStateKeyId) {
            throw new Boom('App state key not present!', { statusCode: 400 });
        }
        let initial;
        let encodeResult;
        await appStatePatchMutex.mutex(async () => {
            await authState.keys.transaction(async () => {
                logger.debug({ patch: patchCreate }, 'applying app patch');
                await resyncAppState([name], false);
                const { [name]: storedSyncVersion } = await authState.keys.get('app-state-sync-version', [name]);
                const currentSyncVersion = appStateVersionSaver.get(name) ?? storedSyncVersion;
                initial = currentSyncVersion ? ensureLTHashStateVersion(currentSyncVersion) : newLTHashState();
                encodeResult = await encodeSyncdPatch(patchCreate, myAppStateKeyId, initial, getAppStateSyncKey);
                const { patch, state } = encodeResult;
                const node = {
                    tag: 'iq',
                    attrs: {
                        to: S_WHATSAPP_NET,
                        type: 'set',
                        xmlns: 'w:sync:app:state'
                    },
                    content: [
                        {
                            tag: 'sync',
                            attrs: {},
                            content: [
                                {
                                    tag: 'collection',
                                    attrs: {
                                        name,
                                        version: (state.version - 1).toString(),
                                        return_snapshot: 'false'
                                    },
                                    content: [
                                        {
                                            tag: 'patch',
                                            attrs: {},
                                            content: proto.SyncdPatch.encode(patch).finish()
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                };
                await query(node);
                if (config.emitOwnEvents) {
                    const { onMutation } = newAppStateChunkHandler(false);
                    const { mutationMap } = await decodePatches(name, [{ ...encodeResult.patch, version: { version: encodeResult.state.version } }], initial, getAppStateSyncKey, downloadOptions, undefined, logger);
                    await emitAppStateMutationsThenSave(mutationMap, onMutation, () => appStateVersionSaver.stage(name, state));
                }
                else {
                    await appStateVersionSaver.stage(name, state);
                }
            }, authState?.creds?.me?.id || 'app-patch');
        });
    };

    const fetchProps = async ({ full = false } = {}) => {
        const hash = full ? undefined : authState?.creds?.lastPropHash;
        const resultNode = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                xmlns: 'abt',
                type: 'get'
            },
            content: [
                {
                    tag: 'props',
                    attrs: {
                        protocol: '1',
                        ...(hash ? { hash } : {})
                    }
                }
            ]
        });
        const propsNode = getBinaryNodeChild(resultNode, 'props');
        if (propsNode) {
            const delta = reduceBinaryNodeToDictionary(propsNode, 'prop');
            const update = {};
            if (full) {
                lastServerProps = delta;
                update.serverProps = delta;
            }
            else if (Object.keys(delta).length) {
                lastServerProps = { ...lastServerProps, ...delta };
                update.serverProps = lastServerProps;
            }
            if (propsNode.attrs?.hash && propsNode.attrs.hash !== authState.creds.lastPropHash) {
                update.lastPropHash = propsNode.attrs.hash;
            }
            if (Object.keys(update).length) {
                Object.assign(authState.creds, update);
                ev.emit('creds.update', update);
            }
        }
        const props = lastServerProps;

        const privacyTokenProp = props['10518'] ?? props['privacy_token_sending_on_all_1_on_1_messages'];
        if (privacyTokenProp !== undefined) {
            serverProps.privacyTokenOn1to1 = privacyTokenProp === 'true' || privacyTokenProp === '1';
        }
        const profilePicProp = props['9666'] ?? props['profile_scraping_privacy_token_in_photo_iq'];
        if (profilePicProp !== undefined) {
            serverProps.profilePicPrivacyToken = profilePicProp === 'true' || profilePicProp === '1';
        }
        const lidIssueProp = props['14303'] ?? props['lid_trusted_token_issue_to_lid'];
        if (lidIssueProp !== undefined) {
            serverProps.lidTrustedTokenIssueToLid = lidIssueProp === 'true' || lidIssueProp === '1';
        }
        const groupCallMaxProp = props['4190'] ?? props['group_call_max_participants'];
        if (groupCallMaxProp !== undefined) {
            const groupCallMax = Number(groupCallMaxProp);
            if (Number.isFinite(groupCallMax) && groupCallMax > 0) {
                serverProps.groupCallMaxParticipants = Math.min(64, Math.floor(groupCallMax));
            }
        }
        logger.debug({ serverProps, count: Object.keys(props).length }, 'fetched props');
        return props;
    };

    const getServerProps = async ({ refresh = false } = {}) => {
        if (refresh) {
            return fetchProps({ full: true });
        }
        if (!Object.keys(lastServerProps).length) {
            await fetchProps({ full: true });
        }
        return lastServerProps;
    };

    const chatModify = (mod, jid) => {
        const patch = chatModificationToAppPatch(mod, jid);
        return appPatch(patch);
    };

    const updateDisableLinkPreviewsPrivacy = (isPreviewsDisabled) => {
        return chatModify({
            disableLinkPreviews: { isPreviewsDisabled }
        }, '');
    };

    const star = (jid, messages, star) => {
        return chatModify({
            star: {
                messages,
                star
            }
        }, jid);
    };

    const addOrEditContact = (jid, contact) => {
        return chatModify({
            contact
        }, jid);
    };

    const removeContact = (jid) => {
        return chatModify({
            contact: null
        }, jid);
    };

    const addLabel = (jid, labels) => {
        return chatModify({
            addLabel: {
                ...labels
            }
        }, jid);
    };

    const addChatLabel = (jid, labelId) => {
        return chatModify({
            addChatLabel: {
                labelId
            }
        }, jid);
    };

    const removeChatLabel = (jid, labelId) => {
        return chatModify({
            removeChatLabel: {
                labelId
            }
        }, jid);
    };

    const addMessageLabel = (jid, messageId, labelId) => {
        return chatModify({
            addMessageLabel: {
                messageId,
                labelId
            }
        }, jid);
    };

    const removeMessageLabel = (jid, messageId, labelId) => {
        return chatModify({
            removeMessageLabel: {
                messageId,
                labelId
            }
        }, jid);
    };

    const addOrEditQuickReply = (quickReply) => {
        return chatModify({
            quickReply
        }, '');
    };

    const removeQuickReply = (timestamp) => {
        return chatModify({
            quickReply: { timestamp, deleted: true }
        }, '');
    };

    const executeInitQueries = async () => {
        await Promise.all([fetchProps(), fetchBlocklist(), fetchPrivacySettings()]);
    };
    const upsertMessage = ev.createBufferedFunction(async (msg, type) => {
        ev.emit('messages.upsert', { messages: [msg], type });
        const learnedUsername = msg.key.participantUsername || (!msg.key.fromMe ? msg.key.remoteJidUsername : undefined);
        if (!!msg.pushName || !!learnedUsername) {
            let jid = msg.key.fromMe ? authState.creds.me.id : msg.key.participant || msg.key.remoteJid;
            jid = jidNormalizedUser(jid);
            const usernameMappings = [];
            if (msg.key.participantUsername) {
                usernameMappings.push({ username: msg.key.participantUsername, jids: [msg.key.participant, msg.key.participantAlt] });
            }
            if (msg.key.remoteJidUsername) {
                usernameMappings.push({ username: msg.key.remoteJidUsername, jids: [msg.key.remoteJid, msg.key.remoteJidAlt] });
            }
            for (const mapping of usernameMappings) {
                const lid = mapping.jids.find(candidate => isLidUser(candidate));
                if (lid) {
                    ev.emit('username-mapping.update', { lid, username: mapping.username });
                }
            }
            if (!msg.key.fromMe) {
                const contactUpdate = { id: jid, notify: msg.pushName, verifiedName: msg.verifiedBizName };
                if (learnedUsername) {
                    contactUpdate.username = learnedUsername;
                }
                ev.emit('contacts.update', [contactUpdate]);
            }

            if (msg.key.fromMe && msg.pushName && authState.creds.me?.name !== msg.pushName) {
                ev.emit('creds.update', { me: { ...authState.creds.me, name: msg.pushName } });
            }
        }
        const historyMsg = getHistoryMsg(msg.message);
        const shouldProcessHistoryMsg = historyMsg
            ? shouldSyncHistoryMessage(historyMsg) &&
                PROCESSABLE_HISTORY_TYPES.includes(historyMsg.syncType)
            : false;
        const historyChunkAlreadyProcessed = !!(historyMsg && shouldProcessHistoryMsg &&
            historyMsg.syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND &&
            hasProcessedHistoryMessage(authState.creds.processedHistoryMessages, msg.key));
        if (historyMsg && syncState === SyncState.AwaitingInitialSync) {
            if (awaitingSyncTimeout) {
                clearTimeout(awaitingSyncTimeout);
                awaitingSyncTimeout = undefined;
            }
            if (shouldProcessHistoryMsg) {
                syncState = SyncState.Syncing;
                logger.info('Transitioned to Syncing state');

            }
            else {
                syncState = SyncState.Online;
                logger.info('History sync skipped, transitioning to Online state and flushing buffer');
                ev.flush();
            }
        }
        const doAppStateSync = async () => {
            if (syncState === SyncState.Syncing) {

                blockedCollections.clear();
                logger.info('Doing app state sync');
                await resyncAppState(ALL_WA_PATCH_NAMES, true);

                syncState = SyncState.Online;
                logger.info('App state sync complete, transitioning to Online state and flushing buffer');
                ev.flush();
                const accountSyncCounter = (authState.creds.accountSyncCounter || 0) + 1;
                ev.emit('creds.update', { accountSyncCounter });
            }
        };
        const results = await Promise.allSettled([
            (async () => {
                if (shouldProcessHistoryMsg) {
                    await doAppStateSync();
                }
            })(),
            processMessage(msg, {
                signalRepository,
                shouldProcessHistoryMsg,
                placeholderResendCache,
                ev,
                creds: authState.creds,
                keyStore: authState.keys,
                logger,
                options: downloadOptions,
                getMessage
            })
        ]);
        if (syncState === SyncState.Syncing) {
            syncState = SyncState.Online;
            logger.info('Sync complete, transitioning to Online state and flushing buffer');
            ev.flush();
        }
        if (results[1].status === 'fulfilled' && historyMsg && shouldProcessHistoryMsg &&
            historyMsg.syncType !== proto.HistorySync.HistorySyncType.ON_DEMAND) {
            const syncType = historyMsg.syncType;
            const recorded = recordHistoryChunk(authState.creds.historySyncProgress, {
                syncType,
                chunkOrder: historyMsg.chunkOrder,
                progress: historyMsg.progress,
                alreadyProcessed: historyChunkAlreadyProcessed
            });
            if (recorded.isNewCycle) {
                if (syncType === proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP) {
                    historySyncStatus.initialBootstrapComplete = false;
                }
                if (syncType === proto.HistorySync.HistorySyncType.RECENT) {
                    historySyncStatus.recentSyncComplete = false;
                }
            }
            if (syncType === proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP &&
                recorded.stage.complete && !historySyncStatus.initialBootstrapComplete) {
                historySyncStatus.initialBootstrapComplete = true;
                ev.emit('messaging-history.status', {
                    syncType,
                    status: 'complete',
                    explicit: true
                });
            }
            if (syncType === proto.HistorySync.HistorySyncType.RECENT && recorded.stage.complete &&
                !recorded.stage.paused && !historySyncStatus.recentSyncComplete) {
                historySyncStatus.recentSyncComplete = true;
                clearTimeout(historySyncPausedTimeout);
                historySyncPausedTimeout = undefined;
                ev.emit('messaging-history.status', {
                    syncType,
                    status: 'complete',
                    explicit: true
                });
            }
            if (recorded.changed) {
                ev.emit('creds.update', { historySyncProgress: recorded.progress });
            }
            if (syncType === proto.HistorySync.HistorySyncType.RECENT && !recorded.stage.complete) {
                armHistorySyncPausedTimer();
            }
        }
        for (const result of results) {
            if (result.status === 'rejected')
                throw result.reason;
        }

        if (msg.message?.protocolMessage?.appStateSyncKeyShare && syncState === SyncState.Syncing) {
            logger.info('App state sync key arrived, triggering app state sync');
            await doAppStateSync();
        }
    });
    ws.on('CB:presence', handlePresenceUpdate);
    ws.on('CB:chatstate', handlePresenceUpdate);
    ws.on('CB:ib,,dirty', async (node) => {
        const { attrs } = getBinaryNodeChild(node, 'dirty');
        const type = attrs.type;
        switch (type) {
            case 'account_sync':
                if (attrs.timestamp) {
                    let { lastAccountSyncTimestamp } = authState.creds;
                    if (lastAccountSyncTimestamp) {
                        await cleanDirtyBits('account_sync', lastAccountSyncTimestamp);
                    }
                    lastAccountSyncTimestamp = +attrs.timestamp;
                    ev.emit('creds.update', { lastAccountSyncTimestamp });
                }
                break;
            case 'groups':

                break;
            default:
                logger.info({ node }, 'received unknown sync');
                break;
        }
    });
    ev.on('connection.update', ({ connection, receivedPendingNotifications }) => {
        if (connection === 'close') {
            blockedCollections.clear();
            clearTimeout(historySyncPausedTimeout);
            historySyncPausedTimeout = undefined;
        }
        if (connection === 'open') {
            if (fireInitQueries) {
                executeInitQueries().catch(error => onUnexpectedError(error, 'init queries'));
            }
            sendPresenceUpdate(markOnlineOnConnect ? 'available' : 'unavailable').catch(error => onUnexpectedError(error, 'presence update requests'));
        }
        if (!receivedPendingNotifications || syncState !== SyncState.Connecting) {
            return;
        }
        restoreHistorySyncStatus();
        syncState = SyncState.AwaitingInitialSync;
        logger.info('Connection is now AwaitingInitialSync, buffering events');
        ev.buffer();
        const willSyncHistory = shouldSyncHistoryMessage(proto.Message.HistorySyncNotification.create({
            syncType: proto.HistorySync.HistorySyncType.RECENT
        }));
        if (!willSyncHistory) {
            logger.info('History sync is disabled by config, not waiting for notification. Transitioning to Online.');
            syncState = SyncState.Online;
            setTimeout(() => ev.flush(), 0);
            return;
        }
        resumeHistorySyncPausedTimer();

        if (authState.creds.accountSyncCounter > 0) {
            logger.info('Reconnection with existing sync data, skipping history sync wait. Transitioning to Online.');
            syncState = SyncState.Online;
            setTimeout(() => ev.flush(), 0);
            return;
        }
        logger.info('First connection, awaiting history sync notification with a 20s timeout.');
        if (awaitingSyncTimeout) {
            clearTimeout(awaitingSyncTimeout);
        }
        awaitingSyncTimeout = setTimeout(() => {
            if (syncState === SyncState.AwaitingInitialSync) {
                logger.warn('Timeout in AwaitingInitialSync, forcing state to Online and flushing buffer');
                syncState = SyncState.Online;
                ev.flush();

                const accountSyncCounter = (authState.creds.accountSyncCounter || 0) + 1;
                ev.emit('creds.update', { accountSyncCounter });
            }
        }, 20000);
    });

    ev.on('creds.update', ({ myAppStateKeyId }) => {
        if (!myAppStateKeyId || blockedCollections.size === 0) {
            return;
        }

        if (syncState === SyncState.Syncing) {
            blockedCollections.clear();
            return;
        }
        const collections = [...blockedCollections];
        blockedCollections.clear();
        logger.info({ collections }, 'app state sync key arrived, re-syncing blocked collections');
        resyncAppState(collections, false).catch(error => onUnexpectedError(error, 'blocked collections resync'));
    });
    ev.on('lid-mapping.update', async ({ lid, pn }) => {
        try {
            await signalRepository.lidMapping.storeLIDPNMappings([{ lid, pn }]);
        }
        catch (error) {
            logger.warn({ lid, pn, error }, 'Failed to store LID-PN mapping');
        }
    });
    ev.on('username-mapping.update', async ({ lid, username }) => {
        try {
            if (username) {
                await signalRepository.usernameMapping.storeUsernameMappings([{ lid, username }]);
            }
            else {
                await signalRepository.usernameMapping.removeUsernameMappings([lid]);
            }
        }
        catch (error) {
            logger.warn({ lid, username, error }, 'Failed to store username mapping');
        }
    });
    registerSocketEndHandler(() => {
        if (awaitingSyncTimeout) {
            clearTimeout(awaitingSyncTimeout);
            awaitingSyncTimeout = undefined;
        }
        clearTimeout(historySyncPausedTimeout);
        historySyncPausedTimeout = undefined;
        if (!config.placeholderResendCache && placeholderResendCache.close) {
            placeholderResendCache.close();
        }
        syncState = SyncState.Connecting;
        privacySettings = undefined;
    });
    const checkAccountHealth = async (jid, options = {}) => {
        const number = String(jid).split('@')[0].split(':')[0];
        const info = {
            jid,
            exists: false,
            isBusiness: false,
            verifiedName: null,
            about: null,
            hasProfilePhoto: false,
            self: null,
            accountStatus: null,
            notes: []
        };
        const accountStatusPromise = typeof sock.getAccountStatus === 'function'
            ? sock.getAccountStatus(options).catch(() => null)
            : Promise.resolve(null);
        const applyAccountStatus = (accountStatus) => {
            if (!accountStatus) {
                return;
            }
            const cap = accountStatus.capping;
            info.accountStatus = accountStatus;
            info.self = {
                capped: accountStatus.capped,
                warned: accountStatus.warned,
                unlimited: cap?.unlimited ?? true,
                remaining: cap?.remaining ?? null,
                status: accountStatus.status,
                healthy: accountStatus.healthy,
                blocked: accountStatus.blocked,
                restricted: accountStatus.restricted,
                permanentBan: accountStatus.permanentBan,
                locked: accountStatus.locked,
                notAuthorized: accountStatus.notAuthorized,
                temporaryBan: accountStatus.temporaryBan,
                temporarySuspension: accountStatus.temporarySuspension,
                reachoutTimeLock: accountStatus.reachoutTimeLock,
                failure: accountStatus.failure,
                capping: cap
            };
            info.notes.push(...accountStatus.notes);
        };
        const [onWa] = await sock.onWhatsApp(number).catch(() => []);
        info.exists = !!onWa?.exists;
        if (onWa?.jid) {
            info.jid = onWa.jid;
        }
        const accountStatus = await accountStatusPromise;
        if (!info.exists) {
            if (accountStatus?.blocked) {
                applyAccountStatus(accountStatus);
            }
            else {
                info.notes.push('Nomor tidak terdaftar di WhatsApp');
            }
            return info;
        }
        const biz = await getBusinessProfile(info.jid).catch(() => null);
        if (biz && Object.keys(biz).length) {
            info.isBusiness = true;
            info.verifiedName = biz.verifiedName || biz.business_name || biz.description || null;
        }
        const status = await fetchStatus(info.jid).catch(() => null);
        const entry = Array.isArray(status) ? status[0] : status;
        info.about = entry?.status?.status ?? entry?.status ?? null;
        const pic = await profilePictureUrl(info.jid, 'image').catch(() => null);
        info.hasProfilePhoto = !!pic;
        if (accountStatus) {
            applyAccountStatus(accountStatus);
        }
        else {
            const cap = await sock.fetchNewChatMessageCap?.().catch(() => null);
            if (cap) {
                info.self = { capped: cap.capped, warned: cap.warned, unlimited: cap.unlimited, remaining: cap.remaining };
                if (cap.capped) {
                    info.notes.push('Akunmu sedang di-cap untuk chat baru, rem dulu');
                }
                else if (cap.warned) {
                    info.notes.push('Akunmu sudah diperingatkan soal chat baru');
                }
                else {
                    info.notes.push('Akunmu sehat untuk chat baru');
                }
            }
        }
        return info;
    };
    return {
        ...sock,
        checkAccountHealth,
        findUserId,
        serverProps,
        fetchProps,
        getServerProps,
        createCallLink,
        getBotListV2,
        messageMutex,
        receiptMutex,
        appStatePatchMutex,
        notificationMutex,
        fetchPrivacySettings,
        upsertMessage,
        appPatch,
        sendPresenceUpdate,
        presenceSubscribe,
        profilePictureUrl,
        fetchBlocklist,
        fetchStatus,
        fetchDisappearingDuration,
        updateProfilePicture,
        removeProfilePicture,
        updateProfileStatus,
        getUsername,
        setUsername,
        removeUsername,
        setUsernamePin,
        removeUsernamePin,
        checkUsernameAvailability,
        updateTextStatus,
        fetchTextStatus,
        contactDiscovery,
        contactsDeltaSync,
        fetchMembershipApprovalRequests,
        fetchGroupMembershipFormForJoin,
        createGroupEmailInvites,
        fetchGroupEmailInvites,
        remindGroupEmailInvite,
        handleOrgMemberPnLidChange,
        getSharableEvent,
        listSharableEvents,
        createSharableEvent,
        updateSharableEvent,
        deleteSharableEvent,
        leaveSharableEvent,
        joinSharableEventViaLink,
        updateSharableEventRsvp,
        getOrCreateSharableEventInviteLink,
        rotateSharableEventInviteLink,
        invalidateSharableEventInviteLink,
        addSharableEventInvitations,
        removeSharableEventInvitations,
        previewSharableEventLink,
        listSharableEventPresetCovers,
        searchSharableEventPlaces,
        validateSharableEventIds,
        fetchAbout,
        fetchServerLinkPreview,
        fetchUserNotices,
        updateUserNoticeStage,
        fetchOptOutList,
        updateOptOut,
        fetchPushSettings,
        updateProfileName,
        updateBlockStatus,
        reportSpam,
        updateDisableLinkPreviewsPrivacy,
        updateCallPrivacy,
        updateMessagesPrivacy,
        updateLastSeenPrivacy,
        updateOnlinePrivacy,
        updateProfilePicturePrivacy,
        updateStatusPrivacy,
        updateReadReceiptsPrivacy,
        updateGroupsAddPrivacy,
        updateDefaultDisappearingMode,
        getBusinessProfile,
        resyncAppState,
        chatModify,
        cleanDirtyBits,
        addOrEditContact,
        removeContact,
        placeholderResendCache,
        addLabel,
        addChatLabel,
        removeChatLabel,
        addMessageLabel,
        removeMessageLabel,
        star,
        addOrEditQuickReply,
        removeQuickReply
    };
};

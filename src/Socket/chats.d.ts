/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function buildProfilePictureQueryContent(type: any, tcTokenContent: any): {
    tag: string;
    attrs: {
        type: any;
        query: string;
    };
}[];
export function readSpamReportResult(sent: {
    tag: string;
    attrs: Record<string, string>;
}, result: any): {
    jid: string;
    flow: string;
    reported: true;
    node: any;
};
export function buildSpamListNode(jid: string, options?: {
    flow?: string;
    source?: string;
    subject?: string;
    isKnownChat?: boolean;
}): {
    tag: string;
    attrs: Record<string, string>;
};
import type { AccountFailureInfo, AccountStatus, AccountTemporaryBan, NewChatMessageCapResult, ReachoutTimelockState } from '../Types/State.js';
export function makeChatsSocket(config: any): {
    checkAccountHealth: (jid: string, options?: { refresh?: boolean }) => Promise<{
        jid: string;
        exists: boolean;
        isBusiness: boolean;
        verifiedName: string | null;
        about: string | null;
        hasProfilePhoto: boolean;
        self: {
            capped: boolean;
            warned: boolean;
            unlimited: boolean;
            remaining: number | null;
            status: string;
            healthy: boolean;
            blocked: boolean;
            restricted: boolean;
            permanentBan: boolean;
            locked: boolean;
            notAuthorized: boolean;
            temporaryBan: AccountTemporaryBan | null;
            temporarySuspension: ReachoutTimelockState | null;
            reachoutTimeLock: ReachoutTimelockState | null;
            failure: AccountFailureInfo | null;
            capping: NewChatMessageCapResult | null;
        } | null;
        accountStatus: AccountStatus | null;
        notes: string[];
    }>;
    findUserId: (pnLid: any) => Promise<{
        lid: undefined;
        phoneNumber: undefined;
    }>;
    serverProps: {
        /** AB prop 10518: gate tctoken on 1:1 messages. Default true (safe: avoids 463). */
        privacyTokenOn1to1: boolean;
        /** AB prop 9666: gate tctoken on profile picture IQs. WA Web default: true. */
        profilePicPrivacyToken: boolean;
        /** AB prop 14303: issue tctokens to LID instead of PN. WA Web default: false. */
        lidTrustedTokenIssueToLid: boolean;
        groupCallMaxParticipants: number;
    };
    /** Every AB prop the server pushed, keyed by both its number and its name. */
    fetchProps: () => Promise<Record<string, string>>;
    getServerProps: (options?: { refresh?: boolean }) => Promise<Record<string, string>>;
    createCallLink: (type: any, event: any, timeoutMs: any) => Promise<any>;
    getBotListV2: () => Promise<{
        jid: any;
        personaId: any;
    }[]>;
    messageMutex: {
        mutex(code: any): any;
    };
    receiptMutex: {
        mutex(code: any): any;
    };
    appStatePatchMutex: {
        mutex(code: any): any;
    };
    notificationMutex: {
        mutex(code: any): any;
    };
    fetchPrivacySettings: (force?: boolean) => Promise<any>;
    upsertMessage: (...args: any[]) => Promise<any>;
    appPatch: (patchCreate: any) => Promise<void>;
    sendPresenceUpdate: (type: any, toJid: any) => Promise<void>;
    presenceSubscribe: (toJid: any) => Promise<void>;
    profilePictureUrl: (jid: any, type?: string, timeoutMs?: number, shouldIncludeTcToken?: boolean) => Promise<any>;
    fetchBlocklist: () => Promise<any>;
    fetchStatus: (...jids: any[]) => Promise<any>;
    fetchDisappearingDuration: (...jids: any[]) => Promise<any>;
    updateProfilePicture: (jid: any, content: any, dimensions: any) => Promise<void>;
    removeProfilePicture: (jid: any) => Promise<void>;
    updateProfileStatus: (status: any) => Promise<void>;
    getUsername: () => Promise<{
        username: string | null;
        state: string | null;
        pin: string | null;
    }>;
    setUsername: (username?: string, options?: {
        reserved?: boolean;
        sessionId?: string;
        source?: string;
    }) => Promise<boolean>;
    removeUsername: () => Promise<boolean>;
    setUsernamePin: (pin: string) => Promise<boolean>;
    removeUsernamePin: () => Promise<boolean>;
    checkUsernameAvailability: (username: string, options?: {
        sessionId?: string;
        source?: string;
    }) => Promise<{
        available: boolean;
        suggestions: string[];
        response: any;
    }>;
    updateTextStatus: (text?: string | null, options?: {
        emoji?: string;
        ephemeralDurationSec?: number;
    }) => Promise<any>;
    fetchTextStatus: (jids: string[] | string) => Promise<any>;
    contactDiscovery: (contacts: {
        phone?: string;
        username?: string;
        pin?: string;
        cachedLid?: string;
        clientCachedLid?: string;
    }[], options?: {
        context?: string;
    }) => Promise<any>;
    contactsDeltaSync: (options?: {
        phoneAdds?: string[];
        usernameAdds?: string[];
        removes?: {
            lid?: string | null;
            normalizedPhone?: string | null;
            normalized_phone?: string | null;
        }[];
        context?: string;
    }) => Promise<any>;
    fetchMembershipApprovalRequests: (groupId: string, options?: {
        queryContext?: string;
        includeUsername?: boolean;
        includeMembershipForm?: boolean;
    }) => Promise<any[]>;
    fetchGroupMembershipFormForJoin: (surface: {
        type: 'inviteCode' | 'privateInvite' | 'subgroup';
        inviteCode?: string;
        groupId?: string;
        adminId?: string | null;
        code?: string;
        expiration?: number | string | null;
        subgroupId?: string;
        subGroupJidHint?: string | null;
    }) => Promise<any>;
    createGroupEmailInvites: (groupId: string, emails: string[] | string) => Promise<any>;
    fetchGroupEmailInvites: (groupId: string) => Promise<any>;
    remindGroupEmailInvite: (groupId: string, inviteId: string) => Promise<any>;
    handleOrgMemberPnLidChange: (notification: {
        xwa2_notify_org_on_member_pn_lid_change?: {
            org_id?: string;
            member_lid?: string;
            new_member_lid?: string;
            phash?: string;
            org_member_updated_ts_usec?: string | number;
        };
        org_id?: string;
        member_lid?: string;
        new_member_lid?: string;
        phash?: string;
        org_member_updated_ts_usec?: string | number;
    }) => {
        orgId: string;
        oldLid: string;
        newLid: string;
        phash: string;
        memberUpdatedTsUsec: string;
    } | null;
    getSharableEvent: (eventId: string, options?: {
        eventLastUpdatedTsUsec?: number | string;
        invitationLastUpdatedTsUsec?: number | string;
    }) => Promise<any>;
    listSharableEvents: (options?: {
        categories?: string[];
        pageSize?: number;
        startTsSec?: number;
        endTsSec?: number;
    }) => Promise<any>;
    createSharableEvent: (input: {
        name: string;
        startTsSec?: number | string;
        start_ts_sec?: number | string;
        description?: string;
        endTsSec?: number | string;
        end_ts_sec?: number | string;
        reminderTsSec?: number | string;
        reminder_ts_sec?: number | string;
        location?: {
            name?: string;
            address?: string | null;
            webUrl?: string | null;
            web_url?: string | null;
            latitude?: number;
            longitude?: number;
            coordinates?: { latitude?: number; longitude?: number };
        };
        allowPlusOne?: boolean;
        maxAdditionalGuests?: number;
        max_additional_guests?: number;
        hideInviteeList?: boolean;
        hide_invitee_list?: boolean;
        cover?: { kind: 'preset'; handle: string } | { kind: 'photo'; base64Jpeg: string };
        coverImageHandle?: string;
        coverImageBlob?: string;
        isPresetImage?: boolean;
        callLinkMediaType?: string;
        callLinkWaitingRoomEnabled?: boolean;
        creationCtx?: { orgId?: string | null; org_id?: string | null; chatJid?: string | null; chat_jid?: string | null };
    }) => Promise<any>;
    updateSharableEvent: (input: {
        eventId: string;
        lastUpdatedTsSec: number | string;
        name?: string;
        description?: string | null;
        startTsSec?: number | string;
        endTsSec?: number | string | null;
        reminderTsSec?: number | string | null;
        clearLocation?: boolean;
        location?: {
            name?: string;
            address?: string | null;
            webUrl?: string | null;
            latitude?: number;
            longitude?: number;
            coordinates?: { latitude?: number; longitude?: number };
        };
        allowPlusOne?: boolean;
        maxAdditionalGuests?: number;
        hideInviteeList?: boolean;
        cover?: { kind: 'preset'; handle: string } | { kind: 'photo'; base64Jpeg: string };
        coverImageHandle?: string;
        coverImageBlob?: string;
        isPresetImage?: boolean;
        callLinkMediaType?: string;
        callLinkWaitingRoomEnabled?: boolean;
    }) => Promise<any>;
    deleteSharableEvent: (eventId: string) => Promise<boolean>;
    leaveSharableEvent: (eventId: string) => Promise<boolean>;
    joinSharableEventViaLink: (linkToken: string, rsvp?: string, extraGuestCount?: number) => Promise<any>;
    updateSharableEventRsvp: (eventId: string, rsvp?: string, extraGuestCount?: number) => Promise<any>;
    getOrCreateSharableEventInviteLink: (eventId: string, pushname?: string) => Promise<{ linkToken: string | null }>;
    rotateSharableEventInviteLink: (eventId: string, pushname?: string) => Promise<{ linkToken: string | null }>;
    invalidateSharableEventInviteLink: (eventId: string) => Promise<boolean>;
    addSharableEventInvitations: (eventId: string, userIds: string[] | string) => Promise<any>;
    removeSharableEventInvitations: (eventId: string, userIds: string[] | string) => Promise<any>;
    previewSharableEventLink: (linkToken: string) => Promise<any>;
    listSharableEventPresetCovers: () => Promise<any>;
    searchSharableEventPlaces: (query: string, center?: { latitude?: number; longitude?: number; lat?: number; lng?: number }) => Promise<any>;
    validateSharableEventIds: (eventIds: string[] | string) => Promise<any>;
    fetchAbout: (jid: string) => Promise<{
        jid: string;
        status: string | null;
        response: any;
    }>;
    fetchServerLinkPreview: (url: string) => Promise<any>;
    fetchUserNotices: (since?: number) => Promise<{
        id?: string;
        stage?: string;
        t?: string;
        version?: string;
        type?: string;
    }[]>;
    updateUserNoticeStage: (noticeId: string | number, stage: string | number) => Promise<void>;
    fetchOptOutList: (options?: {
        category?: string;
        dhash?: string;
    }) => Promise<any[]>;
    updateOptOut: (input: {
        jid: string;
        category: string;
        action: string;
        dhash?: string;
        reason?: string;
        entryPoint?: string;
        signupId?: string;
        duration?: number;
    }) => Promise<void>;
    fetchPushSettings: () => Promise<any>;
    updateProfileName: (name: any) => Promise<void>;
    updateBlockStatus: (jid: any, action: any) => Promise<void>;
    reportSpam: (jid: string, options?: {
        flow?: string;
        source?: string;
        subject?: string;
        isKnownChat?: boolean;
    }) => Promise<{
        jid: string;
        flow: string;
        reported: true;
        node: any;
    }>;
    updateDisableLinkPreviewsPrivacy: (isPreviewsDisabled: any) => Promise<void>;
    updateCallPrivacy: (value: any) => Promise<void>;
    updateMessagesPrivacy: (value: any) => Promise<void>;
    updateLastSeenPrivacy: (value: any) => Promise<void>;
    updateOnlinePrivacy: (value: any) => Promise<void>;
    updateProfilePicturePrivacy: (value: any) => Promise<void>;
    updateStatusPrivacy: (value: any) => Promise<void>;
    updateReadReceiptsPrivacy: (value: any) => Promise<void>;
    updateGroupsAddPrivacy: (value: any) => Promise<void>;
    updateDefaultDisappearingMode: (duration: any) => Promise<void>;
    getBusinessProfile: (jid: any) => Promise<{
        wid: any;
        address: any;
        description: any;
        website: any[];
        email: any;
        category: any;
        business_hours: {
            timezone: any;
            business_config: any;
        };
    } | undefined>;
    resyncAppState: (...args: any[]) => Promise<any>;
    chatModify: (mod: any, jid: any) => Promise<void>;
    cleanDirtyBits: (type: any, fromTimestamp: any) => Promise<void>;
    addOrEditContact: (jid: any, contact: any) => Promise<void>;
    removeContact: (jid: any) => Promise<void>;
    placeholderResendCache: any;
    addLabel: (jid: any, labels: any) => Promise<void>;
    addChatLabel: (jid: any, labelId: any) => Promise<void>;
    removeChatLabel: (jid: any, labelId: any) => Promise<void>;
    addMessageLabel: (jid: any, messageId: any, labelId: any) => Promise<void>;
    removeMessageLabel: (jid: any, messageId: any, labelId: any) => Promise<void>;
    star: (jid: any, messages: any, star: any) => Promise<void>;
    addOrEditQuickReply: (quickReply: any) => Promise<void>;
    removeQuickReply: (timestamp: any) => Promise<void>;
    type: string;
    ws: import("./Client/websocket.js").WebSocketClient;
    ev: {
        process(handler: any): () => void;
        emit(event: any, evData: any): any;
        isBuffering(): boolean;
        buffer: () => void;
        flush: () => boolean;
        createBufferedFunction(work: any): (...args: any[]) => Promise<any>;
        on: (...args: any[]) => any;
        off: (...args: any[]) => any;
        removeAllListeners: (...args: any[]) => any;
        destroy(): void;
    };
    authState: {
        creds: any;
        keys: {
            get: (type: any, ids: any) => Promise<any>;
            set: (data: any) => Promise<void>;
            isInTransaction: () => boolean;
            transaction: (work: any, key: any) => Promise<any>;
        };
    };
    signalRepository: any;
    user: any;
    generateMessageTag: () => string;
    query: (node: any, timeoutMs: any) => Promise<any>;
    waitForMessage: (msgId: any, timeoutMs?: any) => Promise<any>;
    waitForSocketOpen: () => Promise<void>;
    sendRawMessage: (data: any) => Promise<void>;
    sendNode: (frame: any) => Promise<void>;
    logout: (msg: any) => Promise<void>;
    end: (error: any) => Promise<void>;
    registerSocketEndHandler: (handler: any) => void;
    onUnexpectedError: (err: any, msg: any) => void;
    uploadPreKeys: (count?: number) => Promise<void>;
    uploadPreKeysToServerIfRequired: () => Promise<void>;
    digestKeyBundle: () => Promise<void>;
    rotateSignedPreKey: () => Promise<void>;
    requestPairingCode: (phoneNumber: any, customPairingCode: any) => Promise<any>;
    updateServerTimeOffset: ({ attrs }: {
        attrs: any;
    }) => void;
    sendUnifiedSession: () => Promise<void>;
    wamBuffer: import("../index.js").BinaryInfo;
    waitForConnectionUpdate: (check: any, timeoutMs: any) => Promise<void>;
    sendWAMBuffer: (wamBuffer: any) => Promise<any>;
    executeUSyncQuery: (usyncQuery: any) => Promise<any>;
    onWhatsApp: (...phoneNumber: any[]) => Promise<any>;
    onWhatsAppUsername: (...usernames: any[]) => Promise<any>;
    getUsernames: (...jids: any[]) => Promise<any>;
    getLIDForUsername: (username: string) => Promise<string | null>;
    getUsernameForLID: (lid: string) => Promise<string | null>;
    fetchAccountReachoutTimelock: () => Promise<ReachoutTimelockState>;
    fetchNewChatMessageCap: () => Promise<NewChatMessageCapResult>;
    getAccountStatus: (options?: { refresh?: boolean }) => Promise<AccountStatus>;
    getAccountFailure: () => AccountFailureInfo | null;
    clearAccountFailure: () => void;
};

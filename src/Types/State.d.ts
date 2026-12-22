/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import type { Contact } from './Contact.js';
export declare enum SyncState {
    /** The socket is connecting, but we haven't received pending notifications yet. */
    Connecting = 0,
    /** Pending notifications received. Buffering events until we decide whether to sync or not. */
    AwaitingInitialSync = 1,
    /** The initial app state sync (history, etc.) is in progress. Buffering continues. */
    Syncing = 2,
    /** Initial sync is complete, or was skipped. The socket is fully operational and events are processed in real-time. */
    Online = 3
}
export type WAConnectionState = 'open' | 'connecting' | 'close';
export type ConnectionState = {
    /** connection is now open, connecting or closed */
    connection: WAConnectionState;
    /** the error that caused the connection to close */
    lastDisconnect?: {
        error: Boom | Error | undefined;
        date: Date;
    };
    /** is this a new login */
    isNewLogin?: boolean;
    /** the current QR code */
    qr?: string;
    /** has the device received all pending notifications while it was offline */
    receivedPendingNotifications?: boolean;
    /** legacy connection options */
    legacy?: {
        phoneConnected: boolean;
        user?: Contact;
    };
    /**
     * if the client is shown as an active, online client.
     * If this is false, the primary phone and other devices will receive notifs
     * */
    isOnline?: boolean;
    /**
     * When you are in this state, WhatsApp prevents outgoing messages and calls.
     */
    reachoutTimeLock?: ReachoutTimelockState;
    accountFailure?: AccountFailureInfo;
    accountStatus?: AccountStatus;
};
export declare enum ReachoutTimelockEnforcementType {
    BIZ_COMMERCE_VIOLATION_ALCOHOL = "BIZ_COMMERCE_VIOLATION_ALCOHOL",
    BIZ_COMMERCE_VIOLATION_ADULT = "BIZ_COMMERCE_VIOLATION_ADULT",
    BIZ_COMMERCE_VIOLATION_ANIMALS = "BIZ_COMMERCE_VIOLATION_ANIMALS",
    BIZ_COMMERCE_VIOLATION_BODY_PARTS_FLUIDS = "BIZ_COMMERCE_VIOLATION_BODY_PARTS_FLUIDS",
    BIZ_COMMERCE_VIOLATION_DATING = "BIZ_COMMERCE_VIOLATION_DATING",
    BIZ_COMMERCE_VIOLATION_DIGITAL_SERVICES_PRODUCTS = "BIZ_COMMERCE_VIOLATION_DIGITAL_SERVICES_PRODUCTS",
    BIZ_COMMERCE_VIOLATION_DRUGS = "BIZ_COMMERCE_VIOLATION_DRUGS",
    BIZ_COMMERCE_VIOLATION_DRUGS_ONLY_OTC = "BIZ_COMMERCE_VIOLATION_DRUGS_ONLY_OTC",
    BIZ_COMMERCE_VIOLATION_GAMBLING = "BIZ_COMMERCE_VIOLATION_GAMBLING",
    BIZ_COMMERCE_VIOLATION_HEALTHCARE = "BIZ_COMMERCE_VIOLATION_HEALTHCARE",
    BIZ_COMMERCE_VIOLATION_REAL_FAKE_CURRENCY = "BIZ_COMMERCE_VIOLATION_REAL_FAKE_CURRENCY",
    BIZ_COMMERCE_VIOLATION_SUPPLEMENTS = "BIZ_COMMERCE_VIOLATION_SUPPLEMENTS",
    BIZ_COMMERCE_VIOLATION_TOBACCO = "BIZ_COMMERCE_VIOLATION_TOBACCO",
    BIZ_COMMERCE_VIOLATION_VIOLENT_CONTENT = "BIZ_COMMERCE_VIOLATION_VIOLENT_CONTENT",
    BIZ_COMMERCE_VIOLATION_WEAPONS = "BIZ_COMMERCE_VIOLATION_WEAPONS",
    BIZ_QUALITY = "BIZ_QUALITY",
    /** This means there is no restriction */
    DEFAULT = "DEFAULT",
    WEB_COMPANION_ONLY = "WEB_COMPANION_ONLY",
    RESTRICT_ALL_COMPANIONS = "RESTRICT_ALL_COMPANIONS"
}
export declare enum NewChatMessageCappingStatusType {
    NONE = "NONE",
    FIRST_WARNING = "FIRST_WARNING",
    SECOND_WARNING = "SECOND_WARNING",
    CAPPED = "CAPPED"
}
export declare enum NewChatMessageCappingMVStatusType {
    NOT_ELIGIBLE = "NOT_ELIGIBLE",
    NOT_ACTIVE = "NOT_ACTIVE",
    ACTIVE = "ACTIVE",
    ACTIVE_UPGRADE_AVAILABLE = "ACTIVE_UPGRADE_AVAILABLE"
}
export declare enum NewChatMessageCappingOTEStatusType {
    NOT_ELIGIBLE = "NOT_ELIGIBLE",
    ELIGIBLE = "ELIGIBLE",
    ACTIVE_IN_CURRENT_CYCLE = "ACTIVE_IN_CURRENT_CYCLE",
    EXHAUSTED = "EXHAUSTED"
}
export type NewChatMessageCapInfo = {
    total_quota?: number;
    used_quota?: number;
    cycle_start_timestamp?: string;
    cycle_end_timestamp?: string;
    server_sent_timestamp?: string;
    ote_status?: NewChatMessageCappingOTEStatusType;
    mv_status?: NewChatMessageCappingMVStatusType;
    capping_status?: NewChatMessageCappingStatusType;
    status?: NewChatMessageCappingStatusType;
    jid?: string;
    messageId?: string;
};
export type AccountFailureKind =
    | 'generic'
    | 'not-authorized'
    | 'temporary-ban'
    | 'locked'
    | 'client-too-old'
    | 'banned'
    | 'bad-user-agent'
    | 'internal-error'
    | 'experimental'
    | 'service-unavailable'
    | 'unknown';
export type AccountLogoutMessage = {
    header: string | null;
    subtext: string | null;
    locale: string | null;
};
export type AccountFailureInfo = {
    reason: number;
    name: string;
    kind: AccountFailureKind;
    permanent: boolean;
    temporary: boolean;
    expired: boolean;
    shouldLogout: boolean;
    retryable: boolean;
    code: number | null;
    expireSeconds: number | null;
    expiresAt: Date | null;
    remainingMs: number | null;
    message: string | null;
    url: string | null;
    location: string | null;
    logoutMessage: AccountLogoutMessage | null;
    attrs: Record<string, string>;
};
export type AccountTemporaryBan = {
    active: boolean;
    expired: boolean;
    code: number | null;
    expireSeconds: number | null;
    expiresAt: Date | null;
    remainingMs: number | null;
    message: string | null;
    url: string | null;
    reason: number;
};
export type ReachoutTimelockState = {
    isActive?: boolean;
    timeEnforcementEnds?: Date;
    enforcementType?: ReachoutTimelockEnforcementType;
    remainingMs?: number | null;
    expired?: boolean;
};
export type NewChatMessageCapResult = {
    status: string;
    capped: boolean;
    warned: boolean;
    unlimited: boolean;
    totalQuota?: number;
    usedQuota?: number;
    remaining: number | null;
    cycleStart?: number;
    cycleEnd?: number;
    serverTime?: number;
    oteStatus?: string;
    mvStatus?: string;
    subscriptionStatus?: any;
    response: any;
};
export type AccountStatus = {
    status: 'healthy' | 'warned' | 'capped' | 'restricted' | 'temporarily-banned' | 'banned' | 'locked' | 'not-authorized' | AccountFailureKind | 'unknown';
    healthy: boolean;
    blocked: boolean;
    restricted: boolean;
    warned: boolean;
    capped: boolean;
    permanentBan: boolean;
    locked: boolean;
    notAuthorized: boolean;
    temporaryBan: AccountTemporaryBan | null;
    temporarySuspension: ReachoutTimelockState | null;
    reachoutTimeLock: ReachoutTimelockState | null;
    capping: NewChatMessageCapResult | null;
    failure: AccountFailureInfo | null;
    notes: string[];
};

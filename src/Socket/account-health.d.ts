import type {
    AccountFailureInfo,
    AccountStatus,
    AccountTemporaryBan,
    NewChatMessageCapResult,
    ReachoutTimelockState
} from '../Types/State.js';

export declare const ACCOUNT_FAILURE_REASON: Readonly<{
    GENERIC_FAILURE: 400;
    NOT_AUTHORIZED: 401;
    TEMP_BANNED: 402;
    LOCKED: 403;
    CLIENT_TOO_OLD: 405;
    BANNED: 406;
    BAD_USER_AGENT: 409;
    INTERNAL_SERVER_ERROR: 500;
    EXPERIMENTAL: 501;
    SERVICE_UNAVAILABLE: 503;
}>;

export declare function parseAccountFailure(input: any, now?: number | Date): AccountFailureInfo;
export declare function parseReachoutTimelock(
    response: any,
    options?: { now?: number | Date; fallbackMs?: number }
): ReachoutTimelockState;
export declare function parseNewChatMessageCap(response: any): NewChatMessageCapResult;
export declare function buildAccountStatus(input?: {
    failure?: AccountFailureInfo | any;
    reachoutTimeLock?: ReachoutTimelockState | any;
    capping?: NewChatMessageCapResult | any;
    now?: number | Date;
}): AccountStatus & { temporaryBan: AccountTemporaryBan | null };

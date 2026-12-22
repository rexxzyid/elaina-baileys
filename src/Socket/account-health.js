/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { NewChatMessageCappingStatusType, ReachoutTimelockEnforcementType } from '../Types/State.js';

export const ACCOUNT_FAILURE_REASON = Object.freeze({
    GENERIC_FAILURE: 400,
    NOT_AUTHORIZED: 401,
    TEMP_BANNED: 402,
    LOCKED: 403,
    CLIENT_TOO_OLD: 405,
    BANNED: 406,
    BAD_USER_AGENT: 409,
    INTERNAL_SERVER_ERROR: 500,
    EXPERIMENTAL: 501,
    SERVICE_UNAVAILABLE: 503
});

const FAILURE_NAMES = Object.freeze(Object.fromEntries(
    Object.entries(ACCOUNT_FAILURE_REASON).map(([name, reason]) => [reason, name])
));

const FAILURE_KINDS = Object.freeze({
    400: 'generic',
    401: 'not-authorized',
    402: 'temporary-ban',
    403: 'locked',
    405: 'client-too-old',
    406: 'banned',
    409: 'bad-user-agent',
    500: 'internal-error',
    501: 'experimental',
    503: 'service-unavailable'
});

const LOGOUT_REASONS = new Set([401, 403, 406]);
const RETRYABLE_REASONS = new Set([400, 402, 500, 501, 503]);

const toNumber = (value) => {
    if (value === undefined || value === null || value === '') {
        return null;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
};

const toText = (value) => (value === undefined || value === null ? null : String(value));

const toTimestampMs = (value) => {
    if (value instanceof Date) {
        return value.getTime();
    }
    if (typeof value === 'number') {
        return value > 1e12 ? value : value * 1000;
    }
    if (typeof value === 'string' && value.trim()) {
        const numeric = Number(value);
        if (Number.isFinite(numeric)) {
            return numeric > 0 ? (numeric > 1e12 ? numeric : numeric * 1000) : null;
        }
        const parsed = Date.parse(value);
        return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
};

const isTruthyFlag = (value) => value === true || value === 1 || value === '1' || value === 'true';

const isValidEnforcementType = (value) => typeof value === 'string' && Object.values(ReachoutTimelockEnforcementType).includes(value);

const getFailureAttrs = (input) => {
    if (!input || typeof input !== 'object') {
        return {};
    }
    if (input.attrs && typeof input.attrs === 'object') {
        return input.attrs;
    }
    if (input.data && typeof input.data === 'object') {
        if (input.data.attrs && typeof input.data.attrs === 'object') {
            return input.data.attrs;
        }
        return input.data;
    }
    return input;
};

export const parseAccountFailure = (input, now = Date.now()) => {
    if (input && typeof input === 'object' && typeof input.kind === 'string' && typeof input.reason === 'number' && typeof input.permanent === 'boolean') {
        return input;
    }
    if (input?.data?.failure && typeof input.data.failure === 'object') {
        return parseAccountFailure(input.data.failure, now);
    }
    const attrs = getFailureAttrs(input);
    const rawReason = toNumber(attrs.reason);
    const reason = rawReason !== null ? rawReason : ACCOUNT_FAILURE_REASON.GENERIC_FAILURE;
    const kind = FAILURE_KINDS[reason] ?? 'unknown';
    const name = FAILURE_NAMES[reason] ?? 'UNKNOWN';
    const code = toNumber(attrs.code);
    const expireSeconds = toNumber(attrs.expire);
    const baseNow = now instanceof Date ? now.getTime() : Number(now);
    const currentTime = Number.isFinite(baseNow) ? baseNow : Date.now();
    const temporary = kind === 'temporary-ban';
    const permanent = reason === ACCOUNT_FAILURE_REASON.BANNED;
    const expiresAt = temporary && expireSeconds !== null ? new Date(currentTime + Math.max(0, expireSeconds) * 1000) : null;
    const remainingMs = expiresAt ? Math.max(0, expiresAt.getTime() - currentTime) : null;
    const logoutHeader = toText(attrs.logout_message_header);
    const logoutSubtext = toText(attrs.logout_message_subtext);
    const logoutLocale = toText(attrs.logout_message_locale);
    return {
        reason,
        name,
        kind,
        permanent,
        temporary,
        expired: temporary && expiresAt ? remainingMs === 0 : false,
        shouldLogout: LOGOUT_REASONS.has(reason),
        retryable: RETRYABLE_REASONS.has(reason),
        code,
        expireSeconds,
        expiresAt,
        remainingMs,
        message: toText(attrs.message),
        url: toText(attrs.url),
        location: toText(attrs.location),
        logoutMessage: logoutHeader !== null || logoutSubtext !== null || logoutLocale !== null
            ? {
                header: logoutHeader,
                subtext: logoutSubtext,
                locale: logoutLocale
            }
            : null,
        attrs: { ...attrs }
    };
};

export const parseReachoutTimelock = (response, { now = Date.now(), fallbackMs = 0 } = {}) => {
    const data = response?.data && typeof response.data === 'object' ? response.data : response && typeof response === 'object' ? response : {};
    const rawActive = data.is_active ?? data.isActive;
    const isActive = isTruthyFlag(rawActive);
    const baseNow = now instanceof Date ? now.getTime() : Number(now);
    const currentTime = Number.isFinite(baseNow) ? baseNow : Date.now();
    const rawEnds = data.time_enforcement_ends ?? data.timeEnforcementEnds;
    let timeEnforcementEnds;
    if (isActive) {
        const endsMs = toTimestampMs(rawEnds);
        if (endsMs !== null && endsMs > 0) {
            timeEnforcementEnds = new Date(endsMs);
        }
        else if (fallbackMs > 0) {
            timeEnforcementEnds = new Date(currentTime + fallbackMs);
        }
    }
    const rawType = data.enforcement_type ?? data.enforcementType;
    const enforcementType = isValidEnforcementType(rawType) ? rawType : ReachoutTimelockEnforcementType.DEFAULT;
    const remainingMs = isActive && timeEnforcementEnds
        ? Math.max(0, timeEnforcementEnds.getTime() - currentTime)
        : null;
    return {
        isActive,
        timeEnforcementEnds,
        enforcementType,
        remainingMs,
        expired: isActive && timeEnforcementEnds ? remainingMs === 0 : false
    };
};

export const parseNewChatMessageCap = (response) => {
    if (response && typeof response === 'object' && typeof response.capped === 'boolean' && typeof response.warned === 'boolean' && typeof response.status === 'string' && !('capping_status' in response) && !('total_quota' in response)) {
        return response;
    }
    const totalQuota = toNumber(response?.total_quota);
    const usedQuota = toNumber(response?.used_quota);
    const rawStatus = response?.capping_status ?? response?.status;
    const status = Object.values(NewChatMessageCappingStatusType).includes(rawStatus)
        ? rawStatus
        : NewChatMessageCappingStatusType.NONE;
    const unlimited = totalQuota === null || totalQuota < 0;
    return {
        status,
        capped: status === NewChatMessageCappingStatusType.CAPPED,
        warned: status === NewChatMessageCappingStatusType.FIRST_WARNING || status === NewChatMessageCappingStatusType.SECOND_WARNING,
        unlimited,
        totalQuota: totalQuota ?? undefined,
        usedQuota: usedQuota ?? undefined,
        remaining: unlimited ? null : Math.max(totalQuota - (usedQuota ?? 0), 0),
        cycleStart: toNumber(response?.cycle_start_timestamp) ?? undefined,
        cycleEnd: toNumber(response?.cycle_end_timestamp) ?? undefined,
        serverTime: toNumber(response?.server_sent_timestamp) ?? undefined,
        oteStatus: response?.ote_status,
        mvStatus: response?.mv_status,
        subscriptionStatus: response?.subscription_status,
        response: response ?? null
    };
};

export const buildAccountStatus = ({ failure = null, reachoutTimeLock = null, capping = null, now = Date.now() } = {}) => {
    const baseNow = now instanceof Date ? now.getTime() : Number(now);
    const currentTime = Number.isFinite(baseNow) ? baseNow : Date.now();
    const failureInfo = failure ? parseAccountFailure(failure, currentTime) : null;
    const reachout = reachoutTimeLock ? parseReachoutTimelock(reachoutTimeLock, { now: currentTime }) : null;
    const cap = capping ? parseNewChatMessageCap(capping) : null;
    const reachoutActive = Boolean(reachout?.isActive && (!reachout.timeEnforcementEnds || reachout.timeEnforcementEnds.getTime() > currentTime));
    const reachoutInfo = reachout
        ? {
            ...reachout,
            isActive: reachoutActive,
            remainingMs: reachoutActive ? reachout.remainingMs : null,
            expired: Boolean(reachout.isActive && !reachoutActive)
        }
        : null;
    const temporaryFailure = failureInfo?.kind === 'temporary-ban';
    const temporaryRemainingMs = failureInfo?.expiresAt
        ? Math.max(0, failureInfo.expiresAt.getTime() - currentTime)
        : failureInfo?.remainingMs ?? null;
    const temporaryBanActive = Boolean(temporaryFailure && (failureInfo.expiresAt === null || temporaryRemainingMs > 0));
    const temporaryBan = temporaryFailure
        ? {
            active: temporaryBanActive,
            expired: !temporaryBanActive,
            code: failureInfo.code,
            expireSeconds: failureInfo.expireSeconds,
            expiresAt: failureInfo.expiresAt,
            remainingMs: temporaryRemainingMs,
            message: failureInfo.message,
            url: failureInfo.url,
            reason: failureInfo.reason
        }
        : null;
    const permanentBan = failureInfo?.kind === 'banned';
    const locked = failureInfo?.kind === 'locked';
    const notAuthorized = failureInfo?.kind === 'not-authorized';
    const blocked = permanentBan || locked || notAuthorized || temporaryBanActive;
    const restrictiveFailure = failureInfo && !temporaryFailure ? failureInfo : null;
    const hasData = Boolean(failureInfo || reachout || cap);
    let status = 'unknown';
    if (permanentBan) {
        status = 'banned';
    }
    else if (locked) {
        status = 'locked';
    }
    else if (notAuthorized) {
        status = 'not-authorized';
    }
    else if (temporaryBanActive) {
        status = 'temporarily-banned';
    }
    else if (restrictiveFailure) {
        status = failureInfo.kind;
    }
    else if (reachoutActive) {
        status = 'restricted';
    }
    else if (cap?.capped) {
        status = 'capped';
    }
    else if (cap?.warned) {
        status = 'warned';
    }
    else if (hasData) {
        status = 'healthy';
    }
    const healthy = status === 'healthy';
    const restricted = reachoutActive || blocked;
    const notes = [];
    if (permanentBan) {
        notes.push('Akun diblokir permanen oleh WhatsApp');
    }
    else if (locked) {
        notes.push('Akun dikunci oleh WhatsApp');
    }
    else if (notAuthorized) {
        notes.push('Sesi tidak diizinkan; perlu login ulang');
    }
    else if (temporaryBanActive) {
        notes.push(temporaryBan.expireSeconds !== null
            ? `Akun dibanned sementara (${temporaryBan.expireSeconds} detik)`
            : 'Akun dibanned sementara');
    }
    else if (restrictiveFailure && restrictiveFailure.kind !== 'temporary-ban') {
        notes.push(`Koneksi ditolak: ${restrictiveFailure.kind}`);
    }
    if (reachoutActive) {
        notes.push('Akun sedang dibatasi sementara untuk menjalankan fitur tertentu');
    }
    if (cap?.capped) {
        notes.push('Akunmu sedang di-cap untuk chat baru, rem dulu');
    }
    else if (cap?.warned) {
        notes.push('Akunmu sudah diperingatkan soal chat baru');
    }
    if (!hasData) {
        notes.push('Status akun tidak dapat diverifikasi');
    }
    else if (!notes.length) {
        notes.push('Akunmu sehat untuk chat baru');
    }
    return {
        status,
        healthy,
        blocked,
        restricted,
        warned: Boolean(cap?.warned),
        capped: Boolean(cap?.capped),
        permanentBan,
        locked,
        notAuthorized,
        temporaryBan,
        temporarySuspension: reachoutActive ? reachoutInfo : null,
        reachoutTimeLock: reachoutInfo,
        capping: cap,
        failure: failureInfo,
        notes
    };
};

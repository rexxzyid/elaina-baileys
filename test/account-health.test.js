import assert from 'node:assert/strict';
import test from 'node:test';
import {
    ACCOUNT_FAILURE_REASON,
    buildAccountStatus,
    parseAccountFailure,
    parseNewChatMessageCap,
    parseReachoutTimelock
} from '../src/Socket/account-health.js';

const NOW = Date.UTC(2026, 0, 1, 0, 0, 0);

test('parseAccountFailure mengenali temporary ban beserta batas waktunya', () => {
    const failure = parseAccountFailure({
        tag: 'failure',
        attrs: {
            reason: '402',
            code: '104',
            expire: '21600',
            message: 'Terlalu banyak pesan yang sama',
            url: 'https://faq.whatsapp.com/'
        }
    }, NOW);
    assert.equal(failure.reason, ACCOUNT_FAILURE_REASON.TEMP_BANNED);
    assert.equal(failure.name, 'TEMP_BANNED');
    assert.equal(failure.kind, 'temporary-ban');
    assert.equal(failure.temporary, true);
    assert.equal(failure.permanent, false);
    assert.equal(failure.shouldLogout, false);
    assert.equal(failure.retryable, true);
    assert.equal(failure.code, 104);
    assert.equal(failure.expireSeconds, 21600);
    assert.equal(failure.remainingMs, 21600000);
    assert.equal(failure.expiresAt.getTime(), NOW + 21600000);
    assert.equal(failure.message, 'Terlalu banyak pesan yang sama');
    assert.equal(failure.url, 'https://faq.whatsapp.com/');
});

test('parseAccountFailure memisahkan banned permanen, locked, dan auth', () => {
    const banned = parseAccountFailure({ tag: 'failure', attrs: { reason: '406' } }, NOW);
    assert.equal(banned.kind, 'banned');
    assert.equal(banned.permanent, true);
    assert.equal(banned.temporary, false);
    assert.equal(banned.shouldLogout, true);
    const locked = parseAccountFailure({
        attrs: {
            reason: '403',
            logout_message_header: 'Akun dikunci',
            logout_message_subtext: 'Hubungi dukungan',
            logout_message_locale: 'id'
        }
    }, NOW);
    assert.equal(locked.kind, 'locked');
    assert.equal(locked.shouldLogout, true);
    assert.deepEqual(locked.logoutMessage, {
        header: 'Akun dikunci',
        subtext: 'Hubungi dukungan',
        locale: 'id'
    });
    const unauthorized = parseAccountFailure({ data: { reason: '401' } }, NOW);
    assert.equal(unauthorized.kind, 'not-authorized');
    assert.equal(unauthorized.shouldLogout, true);
    assert.equal(parseAccountFailure({ attrs: { reason: '405' } }, NOW).kind, 'client-too-old');
    assert.equal(parseAccountFailure({ attrs: { reason: '409' } }, NOW).kind, 'bad-user-agent');
    assert.equal(parseAccountFailure({ attrs: { reason: '503' } }, NOW).kind, 'service-unavailable');
    assert.equal(parseAccountFailure({ attrs: { reason: '999' } }, NOW).kind, 'unknown');
});

test('parseReachoutTimelock menghitung sisa waktu dan menerima enforcement baru', () => {
    const ends = Math.floor((NOW + 6 * 60 * 60 * 1000) / 1000);
    const active = parseReachoutTimelock({
        is_active: true,
        time_enforcement_ends: String(ends),
        enforcement_type: 'WEB_COMPANION_ONLY'
    }, { now: NOW });
    assert.equal(active.isActive, true);
    assert.equal(active.enforcementType, 'WEB_COMPANION_ONLY');
    assert.equal(active.timeEnforcementEnds.getTime(), NOW + 6 * 60 * 60 * 1000);
    assert.equal(active.remainingMs, 6 * 60 * 60 * 1000);
    assert.equal(active.expired, false);
    const restricted = parseReachoutTimelock({
        is_active: true,
        time_enforcement_ends: String(ends),
        enforcement_type: 'RESTRICT_ALL_COMPANIONS'
    }, { now: NOW });
    assert.equal(restricted.enforcementType, 'RESTRICT_ALL_COMPANIONS');
    const fallback = parseReachoutTimelock({ is_active: true }, { now: NOW, fallbackMs: 60000 });
    assert.equal(fallback.timeEnforcementEnds.getTime(), NOW + 60000);
    const inactive = parseReachoutTimelock({ is_active: false, time_enforcement_ends: '0' }, { now: NOW });
    assert.equal(inactive.isActive, false);
    assert.equal(inactive.timeEnforcementEnds, undefined);
    assert.equal(inactive.remainingMs, null);
    const zeroEnd = parseReachoutTimelock({ is_active: true, time_enforcement_ends: '0' }, { now: NOW });
    assert.equal(zeroEnd.timeEnforcementEnds, undefined);
});

test('parseNewChatMessageCap menormalkan warning, cap, dan kuota', () => {
    const warning = parseNewChatMessageCap({
        capping_status: 'FIRST_WARNING',
        total_quota: '10',
        used_quota: '4',
        cycle_start_timestamp: '100',
        cycle_end_timestamp: '200',
        server_sent_timestamp: '150'
    });
    assert.equal(warning.status, 'FIRST_WARNING');
    assert.equal(warning.warned, true);
    assert.equal(warning.capped, false);
    assert.equal(warning.unlimited, false);
    assert.equal(warning.remaining, 6);
    assert.equal(warning.cycleStart, 100);
    assert.equal(parseNewChatMessageCap(warning), warning);
    const capped = parseNewChatMessageCap({ status: 'CAPPED' });
    assert.equal(capped.capped, true);
    assert.equal(capped.warned, false);
    assert.equal(capped.unlimited, true);
    const unlimited = parseNewChatMessageCap({ capping_status: 'NONE', total_quota: '-1' });
    assert.equal(unlimited.unlimited, true);
    assert.equal(unlimited.remaining, null);
});

test('buildAccountStatus memprioritaskan banned permanen dan banned sementara', () => {
    const permanent = buildAccountStatus({
        failure: { attrs: { reason: '406' } },
        reachoutTimeLock: { is_active: true, time_enforcement_ends: String((NOW + 3600000) / 1000) },
        capping: { capping_status: 'SECOND_WARNING', total_quota: 10, used_quota: 5 },
        now: NOW
    });
    assert.equal(permanent.status, 'banned');
    assert.equal(permanent.permanentBan, true);
    assert.equal(permanent.blocked, true);
    assert.equal(permanent.restricted, true);
    assert.equal(permanent.warned, true);
    assert.equal(permanent.healthy, false);
    assert.ok(permanent.notes.includes('Akun diblokir permanen oleh WhatsApp'));
    const temporary = buildAccountStatus({
        failure: { attrs: { reason: '402', code: '101', expire: '21600' } },
        now: NOW
    });
    assert.equal(temporary.status, 'temporarily-banned');
    assert.equal(temporary.temporaryBan.active, true);
    assert.equal(temporary.temporaryBan.expired, false);
    assert.equal(temporary.temporaryBan.expireSeconds, 21600);
    assert.equal(temporary.temporaryBan.remainingMs, 21600000);
    assert.equal(temporary.permanentBan, false);
    assert.equal(temporary.blocked, true);
    assert.equal(temporary.healthy, false);
    const expired = buildAccountStatus({
        failure: parseAccountFailure({ attrs: { reason: '402', expire: '10' } }, NOW),
        now: NOW + 20000
    });
    assert.equal(expired.temporaryBan.active, false);
    assert.equal(expired.temporaryBan.expired, true);
    assert.equal(expired.status, 'healthy');
});

test('buildAccountStatus melaporkan restricted, capped, warned, dan unknown', () => {
    const ends = (NOW + 6 * 60 * 60 * 1000) / 1000;
    const restricted = buildAccountStatus({
        reachoutTimeLock: { is_active: true, time_enforcement_ends: String(ends), enforcement_type: 'WEB_COMPANION_ONLY' },
        now: NOW
    });
    assert.equal(restricted.status, 'restricted');
    assert.equal(restricted.restricted, true);
    assert.equal(restricted.blocked, false);
    assert.equal(restricted.temporarySuspension.isActive, true);
    assert.equal(restricted.reachoutTimeLock.remainingMs, 21600000);
    assert.equal(restricted.healthy, false);
    const capped = buildAccountStatus({ capping: { capping_status: 'CAPPED', total_quota: 10, used_quota: 10 }, now: NOW });
    assert.equal(capped.status, 'capped');
    assert.equal(capped.capped, true);
    assert.equal(capped.healthy, false);
    const warned = buildAccountStatus({ capping: { capping_status: 'SECOND_WARNING', total_quota: 10, used_quota: 2 }, now: NOW });
    assert.equal(warned.status, 'warned');
    assert.equal(warned.warned, true);
    assert.equal(warned.healthy, false);
    const healthy = buildAccountStatus({
        reachoutTimeLock: { is_active: false },
        capping: { capping_status: 'NONE', total_quota: 10, used_quota: 1 },
        now: NOW
    });
    assert.equal(healthy.status, 'healthy');
    assert.equal(healthy.healthy, true);
    assert.equal(healthy.restricted, false);
    const unknown = buildAccountStatus({ now: NOW });
    assert.equal(unknown.status, 'unknown');
    assert.equal(unknown.healthy, false);
    assert.ok(unknown.notes.includes('Status akun tidak dapat diverifikasi'));
});

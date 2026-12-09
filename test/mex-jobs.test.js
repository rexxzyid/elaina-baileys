/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildContactDiscoveryInput, buildContactsDeltaSyncInput, buildGroupEmailInviteRemindInput, buildGroupEmailInvitesCreateInput, buildGroupEmailInvitesQueryInput, buildMembershipApprovalRequestsVariables, buildMembershipFormVariables, parseOrgMemberPnLidChange } from '../src/Socket/mex-jobs.js';
import { QueryIds, XWAPaths } from '../src/Types/Mex.js';

test('contact discovery builds phone and username entries', () => {
    const input = buildContactDiscoveryInput([
        { phone: '628123', cachedLid: '123@lid' },
        { phone: '+628999' },
        { username: '@rexx', pin: '1234', clientCachedLid: '456@lid' }
    ]);
    assert.deepEqual(input, {
        context: 'SEARCH',
        contacts: [
            { phone: { raw_pn: '+628123' }, client_cached_lid: '123@lid' },
            { phone: { raw_pn: '+628999' }, client_cached_lid: null },
            { username: { raw_un: 'rexx', pin: '1234' }, client_cached_lid: '456@lid' }
        ]
    });
});

test('contact discovery rejects empty and malformed entries', () => {
    assert.throws(() => buildContactDiscoveryInput([]), /at least one contact/);
    assert.throws(() => buildContactDiscoveryInput([{ pin: '1234' }]), /requires phone or username/);
    assert.throws(() => buildContactDiscoveryInput([{ phone: '   ' }]), /requires a phone number/);
});

test('contacts delta sync splits adds and removes', () => {
    const input = buildContactsDeltaSyncInput({
        phoneAdds: ['628123'],
        usernameAdds: ['123@lid'],
        removes: [{ lid: '456@lid', normalizedPhone: '+628999' }]
    });
    assert.deepEqual(input, {
        primary_contacts_add: [
            { phone: { raw_pn: '+628123' } },
            { username: { client_cached_lid: '123@lid' } }
        ],
        primary_contacts_remove: [{ lid: '456@lid', normalized_phone: '+628999' }],
        context: 'INTERACTIVE'
    });
});

test('contacts delta sync keeps empty buckets null', () => {
    assert.deepEqual(buildContactsDeltaSyncInput({ context: 'SEARCH' }), {
        primary_contacts_add: null,
        primary_contacts_remove: null,
        context: 'SEARCH'
    });
});

test('membership approval requests variables use defaults', () => {
    assert.deepEqual(buildMembershipApprovalRequestsVariables('1203630@g.us'), {
        id: '1203630@g.us',
        query_context: 'INTERACTIVE',
        include_username: true,
        include_membership_form: false
    });
    assert.throws(() => buildMembershipApprovalRequestsVariables(''), /needs a group id/);
});

test('membership form variables cover every surface', () => {
    assert.deepEqual(buildMembershipFormVariables({ type: 'inviteCode', inviteCode: 'ABC' }), {
        queryId: '29270709232562495',
        variables: { invite_code: 'ABC' }
    });
    assert.deepEqual(buildMembershipFormVariables({
        type: 'privateInvite',
        groupId: '1203630@g.us',
        adminId: '628123@s.whatsapp.net',
        code: 'XYZ',
        expiration: 1700000000
    }), {
        queryId: '29141119435545142',
        variables: {
            group_jid: '1203630@g.us',
            add_request: {
                admin: '628123@s.whatsapp.net',
                code: 'XYZ',
                expiration: 1700000000
            }
        }
    });
    assert.deepEqual(buildMembershipFormVariables({ type: 'subgroup', subgroupId: '1203631@g.us' }), {
        queryId: '29114851804844885',
        variables: { group_jid: '1203631@g.us', sub_group_jid_hint: null }
    });
    assert.throws(() => buildMembershipFormVariables({ type: 'unknown' }), /unsupported/);
});

test('group email invite inputs match the job module', () => {
    assert.deepEqual(buildGroupEmailInvitesCreateInput('1203630@g.us', ['a@example.com', ' b@example.com ', '']), {
        group_jid: '1203630@g.us',
        emails: ['a@example.com', 'b@example.com']
    });
    assert.deepEqual(buildGroupEmailInvitesQueryInput('1203630@g.us'), { group_jid: '1203630@g.us' });
    assert.deepEqual(buildGroupEmailInviteRemindInput('1203630@g.us', 'INVITE1'), {
        group_jid: '1203630@g.us',
        invite_id: 'INVITE1'
    });
    assert.throws(() => buildGroupEmailInvitesCreateInput('1203630@g.us', []), /at least one email/);
    assert.throws(() => buildGroupEmailInvitesQueryInput(' '), /require a group id/);
    assert.throws(() => buildGroupEmailInviteRemindInput('1203630@g.us', ''), /requires an invite id/);
});

test('org member pn lid change parser mirrors the notification handler', () => {
    const notification = {
        xwa2_notify_org_on_member_pn_lid_change: {
            org_id: '1203630',
            member_lid: '111@lid',
            new_member_lid: '222@lid',
            phash: 'abc',
            org_member_updated_ts_usec: '1700000000'
        }
    };
    assert.deepEqual(parseOrgMemberPnLidChange(notification), {
        orgId: '1203630',
        oldLid: '111',
        newLid: '222',
        phash: 'abc',
        memberUpdatedTsUsec: '1700000000'
    });
    assert.equal(parseOrgMemberPnLidChange({ org_id: '1203630', member_lid: '111@lid', new_member_lid: '111@lid', phash: 'abc', org_member_updated_ts_usec: '1700000000' }), null);
    assert.equal(parseOrgMemberPnLidChange({ org_id: ' ', member_lid: '111@lid', new_member_lid: '222@lid', phash: 'abc', org_member_updated_ts_usec: '1700000000' }), null);
    assert.equal(parseOrgMemberPnLidChange({ org_id: '1203630', member_lid: '111@s.whatsapp.net', new_member_lid: '222@lid', phash: 'abc', org_member_updated_ts_usec: '1700000000' }), null);
    assert.equal(parseOrgMemberPnLidChange({ org_id: '1203630', member_lid: '111@lid', new_member_lid: '222@lid', phash: 'abc', org_member_updated_ts_usec: '17e9' }), null);
});

test('mex tables carry the new operations', () => {
    assert.equal(QueryIds.GROUP_EMAIL_INVITES_CREATE, '28924495523913129');
    assert.equal(QueryIds.GROUP_EMAIL_INVITES_QUERY, '27742383052126908');
    assert.equal(QueryIds.GROUP_EMAIL_INVITES_REMIND, '40721519510794913');
    assert.equal(QueryIds.ORG_MEMBER_PN_LID_CHANGE, '29149456668082979');
    assert.equal(XWAPaths.xwa2_group_create_email_invites, 'xwa2_group_create_email_invites');
    assert.equal(XWAPaths.xwa2_group_query_email_invites, 'xwa2_group_query_email_invites');
    assert.equal(XWAPaths.xwa2_group_remind_email_invite, 'xwa2_group_remind_email_invite');
    assert.equal(XWAPaths.xwa2_notify_org_on_member_pn_lid_change, 'xwa2_notify_org_on_member_pn_lid_change');
    assert.equal(QueryIds.CONTACT_DISCOVERY, '30099113899677332');
    assert.equal(QueryIds.CONTACTS_DELTA_SYNC, '29075106388788204');
    assert.equal(QueryIds.GROUP_MEMBERSHIP_APPROVAL_REQUESTS, '41213668101565839');
    assert.equal(QueryIds.GROUP_MEMBERSHIP_FORM_INVITE, '29270709232562495');
    assert.equal(QueryIds.GROUP_MEMBERSHIP_FORM_ADD_REQUEST, '29141119435545142');
    assert.equal(QueryIds.GROUP_MEMBERSHIP_FORM_LINKED, '29114851804844885');
    assert.equal(QueryIds.ABOUT_STATUS, undefined);
    assert.equal(XWAPaths.xwa2_contact_discovery, 'xwa2_contact_discovery');
    assert.equal(XWAPaths.xwa2_contacts_delta_sync, 'xwa2_contacts_delta_sync');
    assert.equal(XWAPaths.xwa2_group_query_by_id, 'xwa2_group_query_by_id');
    assert.equal(XWAPaths.xwa2_users_updates_since, undefined);
});

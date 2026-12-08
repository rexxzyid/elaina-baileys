/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { QueryIds } from '../Types/Mex.js';

const asArray = value => (Array.isArray(value) ? value : []);

const withPhonePrefix = value => {
    const phone = String(value ?? '').trim();
    if (!phone) {
        throw new Boom('contact entry requires a phone number', { statusCode: 400, data: { value } });
    }
    return phone.startsWith('+') ? phone : `+${phone}`;
};

const withUsernamePrefix = value => String(value ?? '').trim().replace(/^@/, '');

export const buildContactDiscoveryInput = (contacts, context = 'SEARCH') => {
    const entries = asArray(contacts).map(contact => {
        const clientCachedLid = contact?.cachedLid ?? contact?.clientCachedLid ?? null;
        if (contact?.phone !== undefined && contact?.phone !== null) {
            return { phone: { raw_pn: withPhonePrefix(contact.phone) }, client_cached_lid: clientCachedLid };
        }
        if (contact?.username) {
            return {
                username: { raw_un: withUsernamePrefix(contact.username), pin: contact.pin ?? null },
                client_cached_lid: clientCachedLid
            };
        }
        throw new Boom('contact discovery entry requires phone or username', { statusCode: 400, data: { contact } });
    });
    if (!entries.length) {
        throw new Boom('contact discovery requires at least one contact', { statusCode: 400 });
    }
    return { contacts: entries, context };
};

export const buildContactsDeltaSyncInput = ({ phoneAdds, usernameAdds, removes, context = 'INTERACTIVE' } = {}) => {
    const add = [
        ...asArray(phoneAdds).map(phone => ({ phone: { raw_pn: withPhonePrefix(phone) } })),
        ...asArray(usernameAdds).map(lid => ({ username: { client_cached_lid: String(lid) } }))
    ];
    const remove = asArray(removes).map(entry => ({
        lid: entry?.lid ?? null,
        normalized_phone: entry?.normalizedPhone ?? entry?.normalized_phone ?? null
    }));
    return {
        primary_contacts_add: add.length ? add : null,
        primary_contacts_remove: remove.length ? remove : null,
        context
    };
};

export const buildMembershipApprovalRequestsVariables = (groupId, options = {}) => {
    const groupIdValue = String(groupId ?? '').trim();
    if (!groupIdValue) {
        throw new Boom('membership approval request needs a group id', { statusCode: 400 });
    }
    return {
        id: groupIdValue,
        query_context: options.queryContext ?? 'INTERACTIVE',
        include_username: options.includeUsername ?? true,
        include_membership_form: options.includeMembershipForm ?? false
    };
};

export const buildMembershipFormVariables = surface => {
    const type = surface?.type;
    if (type === 'inviteCode' && surface.inviteCode) {
        return {
            queryId: QueryIds.GROUP_MEMBERSHIP_FORM_INVITE,
            variables: { invite_code: surface.inviteCode }
        };
    }
    if (type === 'privateInvite' && surface.groupId && surface.code) {
        return {
            queryId: QueryIds.GROUP_MEMBERSHIP_FORM_ADD_REQUEST,
            variables: {
                group_jid: surface.groupId,
                add_request: {
                    admin: surface.adminId ?? null,
                    code: surface.code,
                    expiration: surface.expiration ?? null
                }
            }
        };
    }
    if (type === 'subgroup' && surface.subgroupId) {
        return {
            queryId: QueryIds.GROUP_MEMBERSHIP_FORM_LINKED,
            variables: { group_jid: surface.subgroupId, sub_group_jid_hint: surface.subGroupJidHint ?? null }
        };
    }
    throw new Boom('unsupported group membership form surface', { statusCode: 400, data: { surface } });
};

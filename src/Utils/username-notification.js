/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { isUsernamePin } from './username.js';

const readString = (value) => (typeof value === 'string' && value.trim().length > 0 ? value.trim() : null);

export const normalizeUsernameJid = (jid) => {
    const value = readString(jid);
    if (!value) {
        return null;
    }
    return value.includes('@') ? value : `${value}@lid`;
};

const baseNotification = (operation) => ({
    operation,
    id: null,
    username: null,
    displayName: null,
    state: null,
    pin: null,
    context: null,
    hash: null,
    self: false,
    hasInfo: false
});

export const parseUsernameNotification = (operation, data) => {
    if (!data || typeof data !== 'object') {
        return null;
    }

    if (operation === 'UsernameSetNotification') {
        const payload = data.xwa2_notify_username_on_change;
        const id = normalizeUsernameJid(payload?.lid);
        if (!id) {
            return null;
        }
        return {
            ...baseNotification(operation),
            id,
            username: readString(payload?.username),
            hasInfo: true
        };
    }

    if (operation === 'UsernameDeleteNotification') {
        const payload = data.xwa2_notify_username_delete;
        const id = normalizeUsernameJid(payload?.lid);
        if (!id) {
            return null;
        }
        return {
            ...baseNotification(operation),
            id,
            displayName: readString(payload?.display_name),
            hasInfo: true
        };
    }

    if (operation === 'UsernameUpdateNotification') {
        const payload = data.xwa2_notify_username_on_update_side_sub;
        const hash = readString(payload?.hash);
        if (!hash) {
            return null;
        }
        return {
            ...baseNotification(operation),
            hash
        };
    }

    if (operation === 'AccountSyncUsernameNotification') {
        const payload = data.xwa2_notify_wa_user;
        const id = normalizeUsernameJid(payload?.lid_jid);
        if (!id) {
            return null;
        }
        const info = payload?.username_info ?? null;
        const pin = readString(info?.pin);
        return {
            ...baseNotification(operation),
            id,
            username: readString(info?.username),
            state: readString(info?.state),
            pin: pin && isUsernamePin(pin) ? pin : null,
            context: readString(info?.context),
            self: true,
            hasInfo: !!info
        };
    }

    return null;
};

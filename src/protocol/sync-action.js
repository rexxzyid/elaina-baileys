/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { isLidUser, isPnUser } from '../WABinary/index.js';

export const processContactAction = (action, id, logger) => {
    const results = [];
    if (!id) {
        logger?.warn({ hasFullName: !!action.fullName, hasLidJid: !!action.lidJid, hasPnJid: !!action.pnJid }, 'contactAction sync: missing id in index');
        return results;
    }
    const lidJid = action.lidJid;
    const idIsPn = isPnUser(id);

    const phoneNumber = idIsPn ? id : action.pnJid || undefined;

    results.push({
        event: 'contacts.upsert',
        data: [
            {
                id,
                name: action.fullName || action.firstName || action.username || undefined,
                username: action.username || undefined,
                lid: lidJid || undefined,
                phoneNumber
            }
        ]
    });

    if (lidJid && isLidUser(lidJid) && idIsPn) {
        results.push({
            event: 'lid-mapping.update',
            data: { lid: lidJid, pn: id }
        });
    }
    const usernameLid = isLidUser(id) ? id : isLidUser(lidJid) ? lidJid : null;
    if (usernameLid && action.username) {
        results.push({
            event: 'username-mapping.update',
            data: { lid: usernameLid, username: action.username }
        });
    }
    return results;
};
export const emitSyncActionResults = (ev, results) => {
    for (const result of results) {
        if (result.event === 'contacts.upsert') {
            ev.emit('contacts.upsert', result.data);
        }
        else if (result.event === 'username-mapping.update') {
            ev.emit('username-mapping.update', result.data);
        }
        else {
            ev.emit('lid-mapping.update', result.data);
        }
    }
};

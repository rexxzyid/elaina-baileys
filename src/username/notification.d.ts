/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export interface UsernameNotification {
    operation: 'UsernameSetNotification' | 'UsernameDeleteNotification' | 'UsernameUpdateNotification' | 'AccountSyncUsernameNotification';
    id: string | null;
    username: string | null;
    displayName: string | null;
    state: string | null;
    pin: string | null;
    context: string | null;
    hash: string | null;
    self: boolean;
    hasInfo: boolean;
}
export declare const normalizeUsernameJid: (jid: string | null | undefined) => string | null;
export declare const parseUsernameNotification: (operation: string, data: unknown) => UsernameNotification | null;

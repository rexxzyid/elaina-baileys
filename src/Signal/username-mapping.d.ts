/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export class UsernameMappingStore {
    constructor(keys: any, logger: any);
    mappingCache: any;
    keys: any;
    logger: any;
    storeUsernameMappings(pairs: Array<{ lid: string; username: string }>): Promise<void>;
    getLIDsForUsernames(usernames: string[]): Promise<Array<{ lid: string; username: string }> | null>;
    getLIDForUsername(username: string): Promise<string | null>;
    getUsernamesForLIDs(lids: string[]): Promise<Array<{ lid: string; username: string }> | null>;
    getUsernameForLID(lid: string): Promise<string | null>;
    removeUsernameMappings(lids: string[]): Promise<void>;
    close(): void;
}

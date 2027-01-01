/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function makeLibSignalRepository(auth: any, logger: any, pnToLIDFunc: any): {
    decryptGroupMessage({ group, authorJid, msg }: {
        group: any;
        authorJid: any;
        msg: any;
    }): any;
    processSenderKeyDistributionMessage({ item, authorJid }: {
        item: any;
        authorJid: any;
    }): Promise<any>;
    decryptMessage({ jid, type, ciphertext }: {
        jid: any;
        type: any;
        ciphertext: any;
    }): Promise<any>;
    encryptMessage({ jid, data }: {
        jid: any;
        data: any;
    }): Promise<any>;
    encryptGroupMessage({ group, meId, data }: {
        group: any;
        meId: any;
        data: any;
    }): Promise<any>;
    getSenderKeyDistributionMessage({ group, meId }: {
        group: any;
        meId: any;
    }): Promise<any>;
    hasSenderKey({ group, meId }: {
        group: any;
        meId: any;
    }): Promise<boolean>;
    rotateGroupSenderKey({ group, meIds }: {
        group: any;
        meIds: any[];
    }): Promise<{
        rotated: number;
        names: string[];
    }>;
    getSessionInfo(jid: any): Promise<{
        baseKey: Uint8Array<any>;
        registrationId: number;
    } | null>;
    injectE2ESession({ jid, session }: {
        jid: any;
        session: any;
    }): Promise<any>;
    jidToSignalProtocolAddress(jid: any): any;
    lidMapping: LIDMappingStore;
    usernameMapping: UsernameMappingStore;
    validateSession(jid: any): Promise<{
        exists: boolean;
        reason: string;
    } | {
        exists: boolean;
        reason?: undefined;
    }>;
    deleteSession(jids: any): Promise<any>;
    close(): void;
    migrateSession(fromJid: any, toJid: any): Promise<any>;
};
import { LIDMappingStore } from './lid-mapping.js';
import { UsernameMappingStore } from './username-mapping.js';

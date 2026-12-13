/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export interface InMemoryStoreLimits {
    maxMessagesPerChat: number;
    maxChats: number;
    maxContacts: number;
    maxGroupMetadata: number;
    maxPresences: number;
    maxLabelAssociations: number;
}
export interface InMemoryStoreConfig extends Partial<InMemoryStoreLimits> {
    socket?: any;
    chatKey?: any;
    labelAssociationKey?: any;
    logger?: any;
}
export declare const DEFAULT_STORE_LIMITS: Readonly<InMemoryStoreLimits>;
export function waChatKey(pin: any): {
    key: (c: any) => string;
    compare: (k1: any, k2: any) => any;
};
export function waMessageID(m: any): any;
export namespace waLabelAssociationKey {
    function key(la: any): any;
    function compare(k1: any, k2: any): any;
}
export function makeInMemoryStore(config?: InMemoryStoreConfig): {
    chats: any;
    limits: InMemoryStoreLimits;
    contacts: {};
    messages: {};
    groupMetadata: {};
    state: {
        connection: string;
    };
    presences: {};
    labels: ObjectRepository;
    labelAssociations: any;
    bind: (ev: any) => () => void;
    close: () => void;
    /** loads messages from the store, if not found -- uses the legacy connection */
    loadMessages: (jid: any, count: any, cursor: any) => Promise<any>;
    /**
     * Get all available labels for profile
     *
     * Keep in mind that the list is formed from predefined tags and tags
     * that were "caught" during their editing.
     */
    getLabels: () => ObjectRepository;
    /**
     * Get labels for chat
     *
     * @returns Label IDs
     **/
    getChatLabels: (chatId: any) => any;
    /**
     * Get labels for message
     *
     * @returns Label IDs
     **/
    getMessageLabels: (messageId: any) => any;
    loadMessage: (jid: any, id: any) => Promise<any>;
    loadMessageById: (id: any) => Promise<any>;
    mostRecentMessage: (jid: any) => Promise<any>;
    fetchImageUrl: (jid: any, sock: any) => Promise<any>;
    fetchGroupMetadata: (jid: any, sock: any) => Promise<any>;
    fetchMessageReceipts: ({ remoteJid, id }: {
        remoteJid: any;
        id: any;
    }) => Promise<any>;
    toJSON: () => {
        chats: any;
        contacts: {};
        messages: {};
        labels: ObjectRepository;
        labelAssociations: any;
    };
    fromJSON: (json: any) => void;
    writeToFile: (path: any) => void;
    readFromFile: (path: any) => void;
};
import { ObjectRepository } from './object-repository.js';

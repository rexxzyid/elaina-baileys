/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { AuthenticationState } from '../Types/index.js';

export declare const CREDS_KEY: string;
export declare function encodeAuthValue(value: unknown): string;
export declare function decodeAuthValue(type: string, raw: string): unknown;
export declare function loadOptionalModule(name: string, usedBy: string): Promise<any>;

export interface AuthStoreEntry {
    type: string;
    id: string;
    value: string;
}

export interface AuthStore {
    read: (type: string, id: string) => Promise<any>;
    readMany: (type: string, ids: string[]) => Promise<Record<string, any>>;
    write: (type: string, id: string, value: string) => Promise<void>;
    apply: (writes: AuthStoreEntry[], removals: Omit<AuthStoreEntry, 'value'>[]) => Promise<void>;
    clear: () => Promise<void>;
    close?: () => Promise<void>;
}

export declare function makeAuthStateFromStore(store: AuthStore): Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
    clearAuth: () => Promise<void>;
    close: () => Promise<void>;
}>;

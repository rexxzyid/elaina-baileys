/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { AuthenticationState } from '../../Types/index.js';

export type SqliteAuthStateOptions = {
    /** Path to the SQLite database. Used when `database` is not supplied. */
    dbPath?: string;
    /** An existing better-sqlite3 connection. */
    database?: any;
};

export declare function useSqliteAuthState(opts: SqliteAuthStateOptions): Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
    clearAuth: () => Promise<void>;
    close: () => Promise<void>;
}>;

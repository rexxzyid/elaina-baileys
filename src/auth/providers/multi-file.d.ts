/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { AuthenticationState } from '../../Types/index.js';

/**
 * Stores the authentication state in a folder.
 */
export declare const useMultiFileAuthState: (folder: string) => Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
}>;

export declare function countAuthFileLocks(): number;

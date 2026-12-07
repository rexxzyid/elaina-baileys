/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { AuthenticationState } from '../../Types/index.js';

export declare function useSingleFileAuthState(fileName: string): Promise<{
    state: AuthenticationState;
    saveCreds: () => Promise<void>;
    flush: () => Promise<void>;
    close: () => Promise<void>;
}>;

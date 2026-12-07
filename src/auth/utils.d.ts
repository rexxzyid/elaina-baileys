/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { AuthenticationCreds, CacheStore, SignalKeyStore, SignalKeyStoreWithTransaction, TransactionCapabilityOptions } from '../Types/index.js';
import type { ILogger } from '../internal/logger.js';

/**
 * Adds caching capability to a SignalKeyStore
 * @param store the store to add caching to
 * @param logger to log trace events
 * @param _cache cache store to use
 */
export declare function makeCacheableSignalKeyStore(store: SignalKeyStore, logger?: ILogger, _cache?: CacheStore): SignalKeyStore;

/**
 * Adds DB-like transaction capability to the SignalKeyStore
 * @param state the key store to apply this capability to
 * @param logger logger to log events
 */
export declare function addTransactionCapability(state: SignalKeyStore, logger: ILogger, { maxCommitRetries, delayBetweenTriesMs }: TransactionCapabilityOptions): SignalKeyStoreWithTransaction;

/** Returns the authenticated user's JID, or throws if creds are not authenticated. */
export declare function assertMeId(creds: AuthenticationCreds): string;

export declare function initAuthCreds(): AuthenticationCreds;

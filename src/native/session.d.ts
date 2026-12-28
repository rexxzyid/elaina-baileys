/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function checkSessionAlive(store: Record<string, any>, options?: Record<string, any>): Promise<{ alive: boolean; status: string | null; canonical: string | null; current: string; mismatch: boolean; raw: any; error?: string }>;
export function adoptCanonicalNumber(store: Record<string, any>, canonical?: string | null, options?: Record<string, any>): Promise<{ renamed: boolean; phoneNumber: string; from?: string; to?: string; result?: any }>;
export function refreshSessionVersion(store: Record<string, any>, options?: Record<string, any>): Promise<{ before?: string; after?: string; candidate: string; changed: boolean; keptNewer: boolean }>;
export function createFileDeviceCache(filePath: string, options?: { ttlMs?: number }): {
    get<T = any>(key: string): Promise<T | undefined>;
    set(key: string, value: any, ttlMs?: number): Promise<void>;
    del(key: string): Promise<void>;
    flushAll(): Promise<void>;
    close(): Promise<void>;
};

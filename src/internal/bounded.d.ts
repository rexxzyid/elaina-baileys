export declare function resolvePositive(value: unknown, fallback: number, name?: string): number;
export declare function setBoundedMapEntry<K, V>(map: Map<K, V>, key: K, value: V, maxEntries: number, onEvict?: (key: K, value: V) => void): void;
export declare function setBoundedObjectEntry<T>(object: Record<string, T>, key: string, value: T, maxEntries: number, onEvict?: (key: string, value: T) => void): void;
export declare function trimObjectToLimit<T>(object: Record<string, T>, maxEntries: number, onEvict?: (key: string, value: T) => void): void;

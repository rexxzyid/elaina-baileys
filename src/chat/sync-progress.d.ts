import type { HistorySyncProgress, HistorySyncStageProgress } from '../Types/Auth.js';
import type { MinimalMessage } from '../Types/Message.js';
export declare const normalizeHistorySyncProgress: (value: unknown) => HistorySyncProgress;
export declare const getHistoryStage: (value: unknown, syncType: number) => HistorySyncStageProgress | undefined;
export declare const recordHistoryChunk: (value: unknown, chunk: {
    syncType: number;
    chunkOrder?: number | null;
    progress?: number | null;
    alreadyProcessed?: boolean;
}) => {
    progress: HistorySyncProgress;
    stage: HistorySyncStageProgress;
    changed: boolean;
    isNewCycle: boolean;
};
export declare const markHistoryStagePaused: (value: unknown, syncType: number) => {
    progress: HistorySyncProgress;
    stage: HistorySyncStageProgress | undefined;
    changed: boolean;
};
export declare const hasProcessedHistoryMessage: (processedHistoryMessages: MinimalMessage[] | undefined, key: {
    id?: string;
    remoteJid?: string;
} | undefined) => boolean;
export declare const emitAppStateMutationsThenSave: <T>(mutationMap: {
    [key: string]: T;
}, onMutation: (mutation: T) => void, saveVersion: () => Promise<void>) => Promise<void>;
export declare const createAppStateVersionSaver: <T>(options: {
    isBuffering: () => boolean;
    saveVersion: (name: string, state: T) => Promise<void>;
    onError?: (error: unknown, name: string) => void;
    pollMs?: number;
    setTimer?: (callback: () => void, ms: number) => unknown;
    clearTimer?: (timer: unknown) => void;
}) => {
    get: (name: string) => T | undefined;
    stage: (name: string, state: T) => Promise<void>;
    dispose: () => void;
};

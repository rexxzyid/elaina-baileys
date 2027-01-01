/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { proto } from '../../WAProto/index.js';

const sanitizeStage = (stage) => {
    if (!stage || typeof stage !== 'object') {
        return undefined;
    }
    const progress = Number(stage.progress);
    const chunks = Array.isArray(stage.chunks)
        ? [...new Set(stage.chunks.filter(chunk => chunk !== null && chunk !== undefined && chunk !== '' && Number.isFinite(Number(chunk))).map(chunk => Number(chunk)))]
        : [];
    return {
        progress: Number.isFinite(progress) ? Math.min(100, Math.max(0, progress)) : 0,
        complete: stage.complete === true,
        ...(stage.paused === true ? { paused: true } : {}),
        chunks
    };
};

export const normalizeHistorySyncProgress = (value) => {
    const stages = {};
    const rawStages = value && typeof value === 'object' && value.stages && typeof value.stages === 'object'
        ? value.stages
        : {};
    for (const syncType of Object.keys(rawStages)) {
        const stage = sanitizeStage(rawStages[syncType]);
        if (stage) {
            stages[syncType] = stage;
        }
    }
    return { stages };
};

export const getHistoryStage = (value, syncType) => {
    return normalizeHistorySyncProgress(value).stages[String(syncType)];
};

export const recordHistoryChunk = (value, { syncType, chunkOrder, progress, alreadyProcessed = false }) => {
    const current = normalizeHistorySyncProgress(value);
    const stageKey = String(syncType);
    const previous = current.stages[stageKey];
    const chunkProgress = Number.isFinite(Number(progress)) && progress !== null && progress !== undefined
        ? Math.min(100, Math.max(0, Number(progress)))
        : undefined;
    const isBootstrap = syncType === proto.HistorySync.HistorySyncType.INITIAL_BOOTSTRAP;
    const completesStage = isBootstrap || (chunkProgress !== undefined && chunkProgress >= 100);
    const startsNewCycle = !!previous?.complete && !alreadyProcessed &&
        (isBootstrap || (chunkProgress !== undefined && chunkProgress < previous.progress));
    if (previous?.complete && !startsNewCycle) {
        return { progress: current, stage: previous, changed: false, isNewCycle: false };
    }
    const base = startsNewCycle || !previous
        ? { progress: 0, complete: false, chunks: [] }
        : previous;
    const chunks = Number.isFinite(Number(chunkOrder)) && chunkOrder !== null && chunkOrder !== undefined && !base.chunks.includes(Number(chunkOrder))
        ? [...base.chunks, Number(chunkOrder)]
        : base.chunks;
    const stage = {
        progress: Math.max(base.progress, chunkProgress ?? (isBootstrap ? 100 : base.progress)),
        complete: base.complete || completesStage,
        chunks
    };
    const changed = startsNewCycle || !previous ||
        stage.progress !== previous.progress ||
        stage.complete !== previous.complete ||
        chunks.length !== previous.chunks.length;
    return {
        progress: { stages: { ...current.stages, [stageKey]: stage } },
        stage,
        changed,
        isNewCycle: startsNewCycle
    };
};

export const markHistoryStagePaused = (value, syncType) => {
    const current = normalizeHistorySyncProgress(value);
    const stageKey = String(syncType);
    const previous = current.stages[stageKey];
    if (!previous || previous.complete) {
        return { progress: current, stage: previous, changed: false };
    }
    const stage = { ...previous, complete: true, paused: true };
    return {
        progress: { stages: { ...current.stages, [stageKey]: stage } },
        stage,
        changed: true
    };
};

export const hasProcessedHistoryMessage = (processedHistoryMessages, key) => {
    if (!Array.isArray(processedHistoryMessages) || !key?.id) {
        return false;
    }
    return processedHistoryMessages.some(entry => entry?.key?.id === key.id &&
        (!entry.key.remoteJid || !key.remoteJid || entry.key.remoteJid === key.remoteJid));
};

export const emitAppStateMutationsThenSave = async (mutationMap, onMutation, saveVersion) => {
    for (const key in mutationMap) {
        onMutation(mutationMap[key]);
    }
    await saveVersion();
};

export const createAppStateVersionSaver = ({ isBuffering, saveVersion, onError, pollMs = 25, setTimer = setTimeout, clearTimer = clearTimeout }) => {
    const pending = new Map();
    let timer;
    let disposed = false;
    const schedule = () => {
        if (disposed || timer || !pending.size) {
            return;
        }
        timer = setTimer(() => {
            timer = undefined;
            void flushPending();
        }, pollMs);
        timer?.unref?.();
    };
    const flushPending = async () => {
        if (disposed || !pending.size) {
            return;
        }
        if (isBuffering()) {
            schedule();
            return;
        }
        for (const [name, state] of [...pending.entries()]) {
            try {
                await saveVersion(name, state);
                if (pending.get(name) === state) {
                    pending.delete(name);
                }
            }
            catch (error) {
                onError?.(error, name);
                schedule();
                return;
            }
        }
        schedule();
    };
    return {
        get(name) {
            return pending.get(name);
        },
        async stage(name, state) {
            pending.set(name, state);
            if (isBuffering()) {
                schedule();
                return;
            }
            await flushPending();
        },
        dispose() {
            disposed = true;
            if (timer) {
                clearTimer(timer);
                timer = undefined;
            }
            pending.clear();
        }
    };
};

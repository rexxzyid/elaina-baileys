import assert from 'node:assert/strict';
import { test } from 'node:test';
import { proto } from '../WAProto/index.js';
import { createAppStateVersionSaver, emitAppStateMutationsThenSave, getHistoryStage, hasProcessedHistoryMessage, markHistoryStagePaused, normalizeHistorySyncProgress, recordHistoryChunk } from '../src/chat/sync-progress.js';

const { INITIAL_BOOTSTRAP, RECENT, ON_DEMAND } = proto.HistorySync.HistorySyncType;

test('history progress resumes per chunk and stage without going backwards', () => {
    let recorded = recordHistoryChunk(undefined, { syncType: RECENT, chunkOrder: 1, progress: 40 });
    assert.equal(recorded.changed, true);
    assert.deepEqual(recorded.stage, { progress: 40, complete: false, chunks: [1] });
    recorded = recordHistoryChunk(recorded.progress, { syncType: RECENT, chunkOrder: 1, progress: 40, alreadyProcessed: true });
    assert.equal(recorded.changed, false);
    recorded = recordHistoryChunk(recorded.progress, { syncType: RECENT, chunkOrder: 2, progress: 25 });
    assert.equal(recorded.stage.progress, 40);
    assert.deepEqual(recorded.stage.chunks, [1, 2]);
    recorded = recordHistoryChunk(recorded.progress, { syncType: RECENT, chunkOrder: 3, progress: 100 });
    assert.equal(recorded.stage.complete, true);
    const redelivered = recordHistoryChunk(recorded.progress, { syncType: RECENT, chunkOrder: 2, progress: 70, alreadyProcessed: true });
    assert.equal(redelivered.changed, false);
    assert.equal(redelivered.stage.complete, true);
    const nextCycle = recordHistoryChunk(recorded.progress, { syncType: RECENT, chunkOrder: 1, progress: 10 });
    assert.equal(nextCycle.isNewCycle, true);
    assert.deepEqual(nextCycle.stage, { progress: 10, complete: false, chunks: [1] });
});

test('initial bootstrap completes on its chunk and paused recent stays terminal', () => {
    const bootstrap = recordHistoryChunk(undefined, { syncType: INITIAL_BOOTSTRAP, chunkOrder: 1 });
    assert.equal(bootstrap.stage.complete, true);
    assert.equal(bootstrap.stage.progress, 100);
    const recent = recordHistoryChunk(bootstrap.progress, { syncType: RECENT, chunkOrder: 1, progress: 55 });
    const paused = markHistoryStagePaused(recent.progress, RECENT);
    assert.equal(paused.changed, true);
    assert.deepEqual(getHistoryStage(paused.progress, RECENT), { progress: 55, complete: true, paused: true, chunks: [1] });
    assert.equal(markHistoryStagePaused(paused.progress, RECENT).changed, false);
    const lateChunk = recordHistoryChunk(paused.progress, { syncType: RECENT, chunkOrder: 2, progress: 100 });
    assert.equal(lateChunk.changed, false);
    assert.equal(lateChunk.stage.paused, true);
});

test('history progress normalization tolerates missing and malformed creds', () => {
    assert.deepEqual(normalizeHistorySyncProgress(undefined), { stages: {} });
    assert.deepEqual(normalizeHistorySyncProgress({ stages: { [RECENT]: { progress: '130', complete: 'yes', chunks: [1, '2', 2, null] } } }), {
        stages: { [RECENT]: { progress: 100, complete: false, chunks: [1, 2] } }
    });
    assert.equal(getHistoryStage(undefined, ON_DEMAND), undefined);
});

test('processed history chunk detection matches message id and chat', () => {
    const processed = [{ key: { id: 'ABC', remoteJid: '123@s.whatsapp.net' } }];
    assert.equal(hasProcessedHistoryMessage(processed, { id: 'ABC', remoteJid: '123@s.whatsapp.net' }), true);
    assert.equal(hasProcessedHistoryMessage(processed, { id: 'ABC', remoteJid: '456@s.whatsapp.net' }), false);
    assert.equal(hasProcessedHistoryMessage(processed, { id: 'XYZ', remoteJid: '123@s.whatsapp.net' }), false);
    assert.equal(hasProcessedHistoryMessage(undefined, { id: 'ABC' }), false);
    assert.equal(hasProcessedHistoryMessage(processed, undefined), false);
});

test('app-state version is saved only after every mutation is emitted', async () => {
    const order = [];
    await emitAppStateMutationsThenSave({ a: 'label', b: 'pin' }, mutation => order.push(`emit:${mutation}`), async () => order.push('save'));
    assert.deepEqual(order, ['emit:label', 'emit:pin', 'save']);
});

test('app-state version is not saved when emitting a mutation fails', async () => {
    let saved = false;
    await assert.rejects(
        emitAppStateMutationsThenSave({ a: 'label' }, () => { throw new Error('listener failed'); }, async () => { saved = true; }),
        /listener failed/
    );
    assert.equal(saved, false);
});

test('app-state version saver waits for buffered mutations to flush', async () => {
    let buffering = true;
    const saved = [];
    const timers = [];
    const saver = createAppStateVersionSaver({
        isBuffering: () => buffering,
        saveVersion: async (name, state) => saved.push([name, state.version]),
        setTimer: callback => {
            timers.push(callback);
            return timers.length;
        },
        clearTimer: () => {}
    });
    await saver.stage('regular_high', { version: 7 });
    assert.deepEqual(saved, []);
    assert.equal(saver.get('regular_high').version, 7);
    timers.shift()();
    await Promise.resolve();
    assert.deepEqual(saved, []);
    buffering = false;
    timers.shift()();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(saved, [['regular_high', 7]]);
    assert.equal(saver.get('regular_high'), undefined);
    await saver.stage('regular_low', { version: 3 });
    assert.deepEqual(saved, [['regular_high', 7], ['regular_low', 3]]);
});

test('app-state version saver keeps pending version when saving fails', async () => {
    const errors = [];
    const timers = [];
    let attempts = 0;
    const saver = createAppStateVersionSaver({
        isBuffering: () => false,
        saveVersion: async () => {
            attempts += 1;
            if (attempts === 1) {
                throw new Error('store unavailable');
            }
        },
        onError: (error, name) => errors.push([name, error.message]),
        setTimer: callback => {
            timers.push(callback);
            return timers.length;
        },
        clearTimer: () => {}
    });
    await saver.stage('critical_block', { version: 11 });
    assert.deepEqual(errors, [['critical_block', 'store unavailable']]);
    assert.equal(saver.get('critical_block').version, 11);
    timers.shift()();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(attempts, 2);
    assert.equal(saver.get('critical_block'), undefined);
});

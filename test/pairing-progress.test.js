import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    applyPairingProgress,
    clearPairingCode,
    hasPairingProgress,
    restorePairingProgress,
    snapshotPairingProgress
} from '../src/Utils/pairing-progress.js';

const freshCreds = () => ({ registered: false });

test('pairing progress survives a normal reconnect', () => {
    const creds = freshCreds();
    const snapshot = snapshotPairingProgress(creds);
    applyPairingProgress(creds, {
        pairingCode: 'ABCD1234',
        me: { id: '628111@s.whatsapp.net', name: '~' }
    });

    assert.equal(hasPairingProgress(creds), true);
    // A connection close only clears the timer in memory; credentials stay intact.
    assert.equal(creds.pairingCode, 'ABCD1234');
    assert.equal(creds.me.id, '628111@s.whatsapp.net');

    // Simulate the reconnect snapshot (undefined because the process may be new).
    assert.equal(snapshot.pairingCode, undefined);
    assert.equal(snapshot.me, undefined);
});

test('pairing progress is cleared only after a definitive failure', () => {
    const creds = freshCreds();
    const snapshot = snapshotPairingProgress(creds);
    applyPairingProgress(creds, {
        pairingCode: 'ABCD1234',
        me: { id: '628111@s.whatsapp.net', name: '~' }
    });

    restorePairingProgress(creds, snapshot);
    assert.equal(creds.pairingCode, undefined);
    assert.equal(creds.me, undefined);
    assert.equal(hasPairingProgress(creds), false);
});

test('restoring a previous authenticated identity keeps it intact', () => {
    const previousMe = { id: '628222@s.whatsapp.net', name: 'old' };
    const creds = { registered: false, pairingCode: 'OLDCODE1', me: previousMe };
    const snapshot = snapshotPairingProgress(creds);
    applyPairingProgress(creds, {
        pairingCode: 'NEWCODE1',
        me: { id: '628111@s.whatsapp.net', name: '~' }
    });

    restorePairingProgress(creds, snapshot);
    assert.equal(creds.pairingCode, 'OLDCODE1');
    assert.equal(creds.me, previousMe);
});

test('a successful pairing drops the code but keeps the authenticated identity', () => {
    const creds = { registered: false, pairingCode: 'ABCD1234', me: { id: '628111@s.whatsapp.net' } };
    Object.assign(creds, { registered: true, account: {} });
    clearPairingCode(creds);

    assert.equal(creds.pairingCode, undefined);
    assert.equal(creds.me.id, '628111@s.whatsapp.net');
    assert.equal(hasPairingProgress(creds), false);
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
/**
 * Pairing progress lives in the credentials (creds.me + creds.pairingCode) so a
 * restartRequired / connection close can resume without asking for another code.
 * These helpers keep that state explicit and make failure cleanup predictable.
 */
export const snapshotPairingProgress = creds => ({
    pairingCode: creds?.pairingCode,
    me: creds?.me
});
export const applyPairingProgress = (creds, { pairingCode, me }) => {
    creds.pairingCode = pairingCode;
    creds.me = me;
};
/**
 * Restores the credentials from before a pairing attempt. Only call this when the
 * attempt definitively failed; a normal reconnect must keep the current progress.
 */
export const restorePairingProgress = (creds, snapshot) => {
    creds.pairingCode = snapshot?.pairingCode;
    creds.me = snapshot?.me;
};
export const clearPairingCode = creds => {
    creds.pairingCode = undefined;
};
export const hasPairingProgress = creds => Boolean(creds?.me?.id && (creds?.pairingCode || creds?.account) && creds.registered !== true);

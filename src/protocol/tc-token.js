/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isHostedPnUser, isJidMetaAI, isLidUser, isPnUser, jidNormalizedUser } from '../WABinary/index.js';
import { unixTimestampSeconds } from '../internal/generics.js';

const BOT_PHONE_REGEX = /^1313555\d{4}$|^131655500\d{2}$/;

export function isRegularUser(jid) {
    if (!jid)
        return false;
    const user = jid.split('@')[0] ?? '';
    if (user === '0')
        return false;
    if (BOT_PHONE_REGEX.test(user))
        return false;
    if (isJidMetaAI(jid))
        return false;
    return !!(isPnUser(jid) || isLidUser(jid) || isHostedPnUser(jid) || isHostedLidUser(jid) || jid.endsWith('@c.us'));
}
const TC_TOKEN_BUCKET_DURATION = 604800;
const TC_TOKEN_NUM_BUCKETS = 4;

export const TC_TOKEN_INDEX_KEY = '__index';

export async function readTcTokenIndex(keys) {
    const data = await keys.get('tctoken', [TC_TOKEN_INDEX_KEY]);
    const entry = data[TC_TOKEN_INDEX_KEY];
    if (!entry?.token?.length)
        return [];
    try {
        const parsed = JSON.parse(Buffer.from(entry.token).toString());
        if (!Array.isArray(parsed))
            return [];
        return parsed.filter((j) => typeof j === 'string' && j.length > 0 && j !== TC_TOKEN_INDEX_KEY);
    }
    catch {
        return [];
    }
}

export async function buildMergedTcTokenIndexWrite(keys, addedJids) {
    const persisted = await readTcTokenIndex(keys);
    const merged = new Set(persisted);
    for (const jid of addedJids) {
        if (jid && jid !== TC_TOKEN_INDEX_KEY)
            merged.add(jid);
    }
    return {
        [TC_TOKEN_INDEX_KEY]: { token: Buffer.from(JSON.stringify([...merged])) }
    };
}

export function isTcTokenExpired(timestamp) {
    if (timestamp === null || timestamp === undefined)
        return true;
    const ts = typeof timestamp === 'string' ? parseInt(timestamp) : timestamp;
    if (isNaN(ts))
        return true;
    const now = Math.floor(Date.now() / 1000);
    const currentBucket = Math.floor(now / TC_TOKEN_BUCKET_DURATION);
    const cutoffBucket = currentBucket - (TC_TOKEN_NUM_BUCKETS - 1);
    const cutoffTimestamp = cutoffBucket * TC_TOKEN_BUCKET_DURATION;
    return ts < cutoffTimestamp;
}
export function shouldSendNewTcToken(senderTimestamp) {
    if (senderTimestamp === undefined)
        return true;
    const now = Math.floor(Date.now() / 1000);
    const currentBucket = Math.floor(now / TC_TOKEN_BUCKET_DURATION);
    const senderBucket = Math.floor(senderTimestamp / TC_TOKEN_BUCKET_DURATION);
    return currentBucket > senderBucket;
}

export async function resolveTcTokenJid(jid, getLIDForPN) {
    if (isLidUser(jid))
        return jid;
    const lid = await getLIDForPN(jid);
    return lid ?? jid;
}

export async function resolveIssuanceJid(jid, issueToLid, getLIDForPN, getPNForLID) {
    if (issueToLid) {
        if (isLidUser(jid))
            return jid;
        const lid = await getLIDForPN(jid);
        return lid ?? jid;
    }
    if (!isLidUser(jid))
        return jid;
    if (getPNForLID) {
        const pn = await getPNForLID(jid);
        return pn ?? jid;
    }
    return jid;
}
export async function buildTcTokenFromJid({ authState, jid, baseContent = [], getLIDForPN }) {
    try {
        const storageJid = await resolveTcTokenJid(jid, getLIDForPN);
        const tcTokenData = await authState.keys.get('tctoken', [storageJid]);
        const entry = tcTokenData?.[storageJid];
        const tcTokenBuffer = entry?.token;
        const timestamp = entry?.timestamp;
        if (!tcTokenBuffer?.length || timestamp === undefined || isTcTokenExpired(timestamp)) {
            if (tcTokenBuffer) {

                const cleared = entry?.senderTimestamp !== undefined
                    ? { token: Buffer.alloc(0), senderTimestamp: entry.senderTimestamp }
                    : null;
                await authState.keys.set({ tctoken: { [storageJid]: cleared } });
            }
            return baseContent.length > 0 ? baseContent : undefined;
        }
        baseContent.push({
            tag: 'tctoken',
            attrs: { t: String(timestamp) },
            content: tcTokenBuffer
        });
        return baseContent;
    }
    catch (error) {
        return baseContent.length > 0 ? baseContent : undefined;
    }
}
export async function storeTcTokensFromIqResult({ result, fallbackJid, keys, getLIDForPN, onNewJidStored }) {
    const tokensNode = getBinaryNodeChild(result, 'tokens');
    if (!tokensNode)
        return;
    const tokenNodes = getBinaryNodeChildren(tokensNode, 'token');
    for (const tokenNode of tokenNodes) {
        if (tokenNode.attrs.type !== 'trusted_contact' || !(tokenNode.content instanceof Uint8Array)) {
            continue;
        }

        const rawJid = jidNormalizedUser(fallbackJid || tokenNode.attrs.jid);
        if (!isRegularUser(rawJid))
            continue;
        const storageJid = await resolveTcTokenJid(rawJid, getLIDForPN);
        const existingTcData = await keys.get('tctoken', [storageJid]);
        const existingEntry = existingTcData[storageJid];
        const existingTs = existingEntry?.timestamp ? Number(existingEntry.timestamp) : 0;
        const incomingTs = tokenNode.attrs.t ? Number(tokenNode.attrs.t) : 0;

        if (!incomingTs)
            continue;
        if (existingTs > 0 && existingTs > incomingTs)
            continue;
        await keys.set({
            tctoken: {
                [storageJid]: {
                    ...existingEntry,
                    token: Buffer.from(tokenNode.content),
                    timestamp: tokenNode.attrs.t
                }
            }
        });
        onNewJidStored?.(storageJid);
    }
}

const inFlightIssuances = new WeakMap();

export async function readTcToken(sock, jid, logger) {
    try {
        const { lidMapping } = sock.signalRepository;
        const storageJid = await resolveTcTokenJid(jidNormalizedUser(jid), lidMapping.getLIDForPN.bind(lidMapping));
        const { [storageJid]: entry } = await sock.authState.keys.get('tctoken', [storageJid]);
        if (entry?.token?.length && !isTcTokenExpired(entry.timestamp)) {
            return entry.token;
        }
    }
    catch (err) {
        logger?.debug({ err, jid }, 'failed to read tctoken');
    }
}

export async function issueTcTokenIfNeeded(sock, jid, logger) {
    try {
        const userJid = jidNormalizedUser(jid);
        if (!isRegularUser(userJid))
            return;
        const { keys } = sock.authState;
        const { lidMapping } = sock.signalRepository;
        const getLIDForPN = lidMapping.getLIDForPN.bind(lidMapping);
        const storageJid = await resolveTcTokenJid(userJid, getLIDForPN);
        let inFlight = inFlightIssuances.get(keys);
        if (!inFlight) {
            inFlight = new Set();
            inFlightIssuances.set(keys, inFlight);
        }
        if (inFlight.has(storageJid))
            return;
        inFlight.add(storageJid);
        try {
            const { [storageJid]: entry } = await keys.get('tctoken', [storageJid]);
            if (!shouldSendNewTcToken(entry?.senderTimestamp))
                return;
            const issueTimestamp = unixTimestampSeconds();
            const issueJid = await resolveIssuanceJid(userJid, sock.serverProps.lidTrustedTokenIssueToLid, getLIDForPN, lidMapping.getPNForLID.bind(lidMapping));
            const result = await sock.issuePrivacyTokens([issueJid], issueTimestamp);
            await storeTcTokensFromIqResult({ result, fallbackJid: storageJid, keys, getLIDForPN });
            const currentData = await keys.get('tctoken', [storageJid]);
            const currentEntry = currentData[storageJid];
            const indexWrite = await buildMergedTcTokenIndexWrite(keys, [storageJid]);
            await keys.set({
                tctoken: {
                    [storageJid]: {
                        token: Buffer.alloc(0),
                        ...currentEntry,
                        senderTimestamp: issueTimestamp
                    },
                    ...indexWrite
                }
            });
        }
        finally {
            inFlight.delete(storageJid);
        }
    }
    catch (err) {
        logger?.debug({ err, jid }, 'failed to issue tctoken');
    }
}

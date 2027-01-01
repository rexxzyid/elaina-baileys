/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { randomBytes } from 'crypto';
import { URL } from 'url';
import { promisify } from 'util';
import { proto } from '../../WAProto/index.js';
import { INITIAL_PREKEY_COUNT, MIN_PREKEY_COUNT, NOISE_WA_HEADER, PROCESSABLE_HISTORY_TYPES, TimeMs, UPLOAD_TIMEOUT, PAIRING_RESPONSE_GRACE_MS } from '../Defaults/index.js';
import { QueryIds } from '../Types/index.js';
import { DisconnectReason, XWAPaths } from '../Types/index.js';
import { addTransactionCapability, aesEncryptCTR, bindWaitForConnectionUpdate, buildPairingQRData, bytesToCrockford, configureSuccessfulPairing, Curve, derivePairingCodeKey, generateLoginNode, generateMdTagPrefix, generateRegistrationNode, getCodeFromWSError, getErrorCodeFromStreamError, getNextPreKeysNode, getPairingCodePlatform, makeEventBuffer, makeNoiseHandler, promiseTimeout, sanitizeBrowser, signedKeyPair, stripUsernamePrefix, USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, xmppSignedPreKey } from '../public-api.js';
import { assertNodeErrorFree, binaryNodeToString, encodeBinaryNode, getAllBinaryNodeChildren, getBinaryNodeChild, getBinaryNodeChildren, isHostedLidUser, isLidUser, jidDecode, jidEncode, jidNormalizedUser, S_WHATSAPP_NET } from '../WABinary/index.js';
import { BinaryInfo } from '../WAM/BinaryInfo.js';
import { USyncQuery, USyncUser } from '../WAUSync/index.js';
import { WebSocketClient } from './Client/index.js';
import { executeWMexQuery } from './mex.js';
import { isAndroidBrowser } from '../internal/android-browser.js';
import { emitFrameCallbacks } from './frame-callbacks.js';
import { buildAccountStatus, parseAccountFailure, parseNewChatMessageCap, parseReachoutTimelock } from './account-health.js';

export const makeSocket = (config) => {
    const { waWebSocketUrl, connectTimeoutMs, logger, keepAliveIntervalMs, browser: configuredBrowser, auth: authState, printQRInTerminal, defaultQueryTimeoutMs, transactionOpts, qrTimeout, pairingCodeTimeoutMs, makeSignalRepository } = config;
    const browser = sanitizeBrowser(configuredBrowser);
    config.browser = browser;
    const publicWAMBuffer = new BinaryInfo();
    let serverTimeOffsetMs = 0;
    let lastAccountFailure = null;
    let lastReachoutTimeLock = null;
    let lastMessageCap = null;
    const uqTagId = generateMdTagPrefix();
    const generateMessageTag = () => `${uqTagId}${epoch++}`;
    if (printQRInTerminal) {
        logger.warn({}, '⚠️ The printQRInTerminal option has been deprecated. You will no longer receive QR codes in the terminal automatically. Please listen to the connection.update event yourself and handle the QR your way. You can remove this message by removing this opttion. This message will be removed in a future version.');
    }
    if (isAndroidBrowser(browser)) {
        logger.warn('⚠️ Using the Android browser is experimental and may lead to unexpected behavior. Use at your own risk.');
    }
    const syncDisabled = PROCESSABLE_HISTORY_TYPES.map(syncType => config.shouldSyncHistoryMessage({ syncType })).filter(x => x === false)
        .length === PROCESSABLE_HISTORY_TYPES.length;
    if (syncDisabled) {
        logger.warn('⚠️ DANGER: DISABLING ALL SYNC BY shouldSyncHistoryMsg PREVENTS BAILEYS FROM ACCESSING INITIAL LID MAPPINGS, LEADING TO INSTABILIY AND SESSION ERRORS');
    }
    const url = new URL(waWebSocketUrl);
    if (config.mobile || url.protocol === 'tcp:') {
        throw new Boom('Mobile API is not supported anymore', { statusCode: DisconnectReason.loggedOut });
    }
    const route = authState?.creds?.routingInfo;
    if (url.href === 'wss://web.whatsapp.com/ws/chat' && Buffer.isBuffer(route) && route.length) {
        url.searchParams.set('ED', route.toString('base64url'));
    }

    const ephemeralKeyPair = Curve.generateKeyPair();

    const noise = makeNoiseHandler({
        keyPair: ephemeralKeyPair,
        NOISE_HEADER: NOISE_WA_HEADER,
        logger,
        routingInfo: authState?.creds?.routingInfo
    });
    const ws = new WebSocketClient(url, config);
    ws.connect();
    const sendPromise = promisify(ws.send);

    const sendRawMessage = async (data) => {
        if (!ws.isOpen) {
            throw new Boom('Connection Closed', { statusCode: DisconnectReason.connectionClosed });
        }
        const bytes = noise.encodeFrame(data);
        await promiseTimeout(connectTimeoutMs, async (resolve, reject) => {
            try {
                await sendPromise.call(ws, bytes);
                resolve();
            }
            catch (error) {
                reject(error);
            }
        });
    };

    const sendNode = (frame) => {
        if (logger.level === 'trace') {
            logger.trace({ xml: binaryNodeToString(frame), msg: 'xml send' });
        }
        const buff = encodeBinaryNode(frame);
        return sendRawMessage(buff);
    };

    const waitForMessage = async (msgId, timeoutMs = defaultQueryTimeoutMs) => {
        let onRecv;
        let onErr;
        try {
            const result = await promiseTimeout(timeoutMs, (resolve, reject) => {
                onRecv = data => {
                    resolve(data);
                };
                onErr = err => {
                    reject(err ||
                        new Boom('Connection Closed', {
                            statusCode: DisconnectReason.connectionClosed
                        }));
                };
                ws.on(`TAG:${msgId}`, onRecv);
                ws.on('close', onErr);
                ws.on('error', onErr);
                return () => reject(new Boom('Query Cancelled'));
            });
            return result;
        }
        catch (error) {

            if (error instanceof Boom && error.output?.statusCode === DisconnectReason.timedOut) {
                logger?.warn?.({ msgId }, 'timed out waiting for message');
                return undefined;
            }
            throw error;
        }
        finally {
            if (onRecv)
                ws.off(`TAG:${msgId}`, onRecv);
            if (onErr) {
                ws.off('close', onErr);
                ws.off('error', onErr);
            }
        }
    };

    const query = async (node, timeoutMs) => {
        if (!node.attrs.id) {
            node.attrs.id = generateMessageTag();
        }
        const msgId = node.attrs.id;
        const result = await promiseTimeout(timeoutMs, async (resolve, reject) => {
            const result = waitForMessage(msgId, timeoutMs).catch(reject);
            sendNode(node)
                .then(async () => resolve(await result))
                .catch(reject);
        });
        if (result && 'tag' in result) {
            assertNodeErrorFree(result);
        }
        return result;
    };

    const digestKeyBundle = async () => {
        const res = await query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, type: 'get', xmlns: 'encrypt' },
            content: [{ tag: 'digest', attrs: {} }]
        });
        const digestNode = getBinaryNodeChild(res, 'digest');
        if (!digestNode) {
            await uploadPreKeys();
            throw new Error('encrypt/get digest returned no digest node');
        }
    };

    const rotateSignedPreKey = async () => {
        const newId = (creds.signedPreKey.keyId || 0) + 1;
        const skey = await signedKeyPair(creds.signedIdentityKey, newId);
        await query({
            tag: 'iq',
            attrs: { to: S_WHATSAPP_NET, type: 'set', xmlns: 'encrypt' },
            content: [
                {
                    tag: 'rotate',
                    attrs: {},
                    content: [xmppSignedPreKey(skey)]
                }
            ]
        });

        ev.emit('creds.update', { signedPreKey: skey });
    };
    const executeUSyncQuery = async (usyncQuery) => {
        if (usyncQuery.protocols.length === 0) {
            throw new Boom('USyncQuery must have at least one protocol');
        }

        const validUsers = usyncQuery.users;
        const userNodes = validUsers.map(user => {
            return {
                tag: 'user',
                attrs: {
                    jid: !user.phone ? user.id : undefined
                },
                content: usyncQuery.protocols.map(a => a.getUserElement(user)).filter(a => a !== null)
            };
        });
        const listNode = {
            tag: 'list',
            attrs: {},
            content: userNodes
        };
        const queryNode = {
            tag: 'query',
            attrs: {},
            content: usyncQuery.protocols.map(a => a.getQueryElement())
        };
        const iq = {
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'usync'
            },
            content: [
                {
                    tag: 'usync',
                    attrs: {
                        context: usyncQuery.context,
                        mode: usyncQuery.mode,
                        sid: generateMessageTag(),
                        last: 'true',
                        index: '0'
                    },
                    content: [queryNode, listNode]
                }
            ]
        };
        const result = await query(iq);
        return usyncQuery.parseUSyncQueryResult(result);
    };
    const onWhatsApp = async (...phoneNumber) => {
        let usyncQuery = new USyncQuery();
        let contactEnabled = false;
        for (const jid of phoneNumber) {
            if (isLidUser(jid)) {
                logger?.warn('LIDs are not supported with onWhatsApp');
                continue;
            }
            else {
                if (!contactEnabled) {
                    contactEnabled = true;
                    usyncQuery = usyncQuery.withContactProtocol();
                }
                const phone = `+${jid.replace('+', '').split('@')[0]?.split(':')[0]}`;
                usyncQuery.withUser(new USyncUser().withPhone(phone));
            }
        }
        if (usyncQuery.users.length === 0) {
            return [];
        }
        const results = await executeUSyncQuery(usyncQuery);
        if (results) {
            return results.list
                .filter(a => a.id && a.contact?.type === 'in')
                .map(({ id }) => ({ jid: id, exists: true }));
        }
    };
    const onWhatsAppUsername = async (...usernames) => {
        let usyncQuery = new USyncQuery().withContactProtocol('lid');
        let added = 0;
        const requestedUsernames = [];
        for (const entry of usernames) {
            const raw = typeof entry === 'string' ? entry : entry?.username;
            const username = typeof raw === 'string' ? raw.replace(/^@/, '').trim() : '';
            if (!username || username.length < USERNAME_MIN_LENGTH || username.length > USERNAME_MAX_LENGTH) {
                continue;
            }
            const user = new USyncUser().withUsername(username);
            const pin = typeof entry === 'object' && entry !== null ? entry.pin ?? entry.usernameKey : undefined;
            if (pin !== undefined && pin !== null) {
                user.withUsernameKey(pin);
            }
            usyncQuery.withUser(user);
            requestedUsernames.push(username);
            added++;
        }
        if (added === 0) {
            return [];
        }
        const results = await executeUSyncQuery(usyncQuery);
        if (results) {
            const found = results.list
                .filter(a => a.id && a.contact && a.contact.type !== 'out')
                .map(({ id, contact }) => ({ jid: id, exists: true, username: contact?.username }));
            const mappings = [];
            for (const entry of found) {
                const username = entry.username || (added === 1 ? requestedUsernames[0] : undefined);
                if (username) {
                    mappings.push({ lid: entry.jid, username });
                }
            }
            if (mappings.length > 0) {
                try {
                    await signalRepository.usernameMapping.storeUsernameMappings(mappings);
                }
                catch (error) {
                    logger?.warn?.({ error }, 'failed to store username mapping');
                }
            }
            return found.map(({ jid, exists }) => ({ jid, exists }));
        }
        return [];
    };
    const getUsernames = async (...jids) => {
        const list = jids.flat();
        let usyncQuery = new USyncQuery().withUsernameProtocol();
        let added = 0;
        for (const entry of list) {
            const value = typeof entry === 'string' ? entry : '';
            if (!value || !value.includes('@')) {
                continue;
            }
            usyncQuery.withUser(new USyncUser().withId(jidNormalizedUser(value)));
            added++;
        }
        if (added === 0) {
            return [];
        }
        const results = await executeUSyncQuery(usyncQuery);
        if (results) {
            const found = results.list
                .filter(a => typeof a.username === 'string' && a.username.length > 0)
                .map(({ username, id }) => ({ jid: id, username }));
            if (found.length > 0) {
                try {
                    await signalRepository.usernameMapping.storeUsernameMappings(found.map(({ jid, username }) => ({ lid: jid, username })));
                }
                catch (error) {
                    logger?.warn?.({ error }, 'failed to store username mapping');
                }
            }
            return found;
        }
        return [];
    };
    const getLIDForUsername = async (username) => {
        const value = typeof username === 'string' ? stripUsernamePrefix(username).trim() : '';
        if (!value) {
            return null;
        }
        const cached = await signalRepository.usernameMapping.getLIDForUsername(value);
        if (cached) {
            return cached;
        }
        const results = await onWhatsAppUsername(value);
        return results[0]?.jid || null;
    };
    const getUsernameForLID = async (lid) => {
        if (typeof lid !== 'string' || (!isLidUser(lid) && !isHostedLidUser(lid))) {
            return null;
        }
        const cached = await signalRepository.usernameMapping.getUsernameForLID(lid);
        if (cached) {
            return cached;
        }
        const results = await getUsernames(lid);
        return results[0]?.username || null;
    };
    const pnFromLIDUSync = async (jids) => {
        const usyncQuery = new USyncQuery().withLIDProtocol().withContext('background');
        for (const jid of jids) {
            if (isLidUser(jid)) {
                logger?.warn('LID user found in LID fetch call');
                continue;
            }
            else {
                usyncQuery.withUser(new USyncUser().withId(jid));
            }
        }
        if (usyncQuery.users.length === 0) {
            return [];
        }
        const results = await executeUSyncQuery(usyncQuery);
        if (results) {
            return results.list.filter(a => !!a.lid).map(({ lid, id }) => ({ pn: id, lid: lid }));
        }
        return [];
    };
    const ev = makeEventBuffer(logger, config.maxEventListeners);
    const { creds } = authState;

    const keys = addTransactionCapability(authState.keys, logger, transactionOpts);
    const signalRepository = makeSignalRepository({ creds, keys }, logger, pnFromLIDUSync);
    let lastDateRecv;
    let epoch = 1;
    let keepAliveReq;
    let keepAliveGeneration = 0;
    let qrTimer;
    let refreshPairingQR;
    let closed = false;
    const socketEndHandlers = [];
    let connectionReady = false;
    const connectionReadyWaiters = new Set();
    const markConnectionReady = () => {
        connectionReady = true;
        for (const waiter of connectionReadyWaiters) {
            waiter.resolve();
        }
        connectionReadyWaiters.clear();
    };
    const failConnectionReady = error => {
        const reason = error || new Boom('Connection Closed', { statusCode: DisconnectReason.connectionClosed });
        for (const waiter of connectionReadyWaiters) {
            waiter.reject(reason);
        }
        connectionReadyWaiters.clear();
    };
    const waitForConnectionReady = () => {
        if (connectionReady) {
            return Promise.resolve();
        }
        if (closed) {
            return Promise.reject(new Boom('Connection Closed', { statusCode: DisconnectReason.connectionClosed }));
        }
        return new Promise((resolve, reject) => {
            connectionReadyWaiters.add({ resolve, reject });
        });
    };

    const onUnexpectedError = (err, msg) => {
        logger.error({ err }, `unexpected error in '${msg}'`);
    };

    const awaitNextMessage = async (sendMsg) => {
        if (!ws.isOpen) {
            throw new Boom('Connection Closed', {
                statusCode: DisconnectReason.connectionClosed
            });
        }
        let onOpen;
        let onClose;
        const result = promiseTimeout(connectTimeoutMs, (resolve, reject) => {
            onOpen = resolve;
            onClose = mapWebSocketError(reject);
            ws.on('frame', onOpen);
            ws.on('close', onClose);
            ws.on('error', onClose);
        }).finally(() => {
            ws.off('frame', onOpen);
            ws.off('close', onClose);
            ws.off('error', onClose);
        });
        if (sendMsg) {
            sendRawMessage(sendMsg).catch(onClose);
        }
        return result;
    };

    const validateConnection = async () => {
        let helloMsg = {
            clientHello: { ephemeral: ephemeralKeyPair.public }
        };
        helloMsg = proto.HandshakeMessage.fromObject(helloMsg);
        logger.info({ browser, helloMsg }, 'connected to WA');
        const init = proto.HandshakeMessage.encode(helloMsg).finish();
        const result = await awaitNextMessage(init);
        const handshake = proto.HandshakeMessage.decode(result);
        logger.trace({ handshake }, 'handshake recv from WA');
        const keyEnc = noise.processHandshake(handshake, creds.noiseKey);
        let node;
        // requestPairingCode persists me + pairingCode before the server accepts it.
        // Reconnecting after a failed attempt must register again, not log in.
        const pendingPairingCode = !creds.registered && Boolean(creds.me && creds.pairingCode);
        if (!creds.me || pendingPairingCode) {
            node = generateRegistrationNode(creds, config);
            logger.info({ node }, 'not logged in, attempting registration...');
        }
        else {
            node = generateLoginNode(creds.me.id, config);
            logger.info({ node }, 'logging in...');
        }
        const payloadEnc = noise.encrypt(proto.ClientPayload.encode(node).finish());
        await sendRawMessage(proto.HandshakeMessage.encode({
            clientFinish: {
                static: keyEnc,
                payload: payloadEnc
            }
        }).finish());
        await noise.finishInit();
        startKeepAliveRequest();
        markConnectionReady();
    };
    const getAvailablePreKeysOnServer = async () => {
        const result = await query({
            tag: 'iq',
            attrs: {
                id: generateMessageTag(),
                xmlns: 'encrypt',
                type: 'get',
                to: S_WHATSAPP_NET
            },
            content: [{ tag: 'count', attrs: {} }]
        });
        const countChild = getBinaryNodeChild(result, 'count');
        return +countChild.attrs.value;
    };

    let uploadPreKeysPromise = null;

    const uploadPreKeys = async (count = MIN_PREKEY_COUNT) => {
        if (uploadPreKeysPromise) {
            logger.debug('Pre-key upload already in progress, waiting for completion');
            await uploadPreKeysPromise;
            return;
        }
        const uploadLogic = async (retryCount) => {
            logger.info({ count, retryCount }, 'uploading pre-keys');

            const node = await keys.transaction(async () => {
                logger.debug({ requestedCount: count }, 'generating pre-keys with requested count');
                const { update, node } = await getNextPreKeysNode({ creds, keys }, count);

                ev.emit('creds.update', update);
                return node;
            }, creds?.me?.id || 'upload-pre-keys');

            try {
                await query(node);
                logger.info({ count }, 'uploaded pre-keys successfully');
            }
            catch (uploadError) {
                logger.error({ uploadError: uploadError.toString(), count }, 'Failed to upload pre-keys to server');

                if (retryCount < 3) {
                    const backoffDelay = Math.min(1000 * Math.pow(2, retryCount), 10000);
                    logger.info(`Retrying pre-key upload in ${backoffDelay}ms`);
                    await new Promise(resolve => setTimeout(resolve, backoffDelay));
                    return uploadLogic(retryCount + 1);
                }
                throw uploadError;
            }
        };

        uploadPreKeysPromise = Promise.race([
            uploadLogic(0),
            new Promise((_, reject) => setTimeout(() => reject(new Boom('Pre-key upload timeout', { statusCode: 408 })), UPLOAD_TIMEOUT))
        ]);
        try {
            await uploadPreKeysPromise;
        }
        finally {
            uploadPreKeysPromise = null;
        }
    };
    const verifyCurrentPreKeyExists = async () => {
        const currentPreKeyId = creds.nextPreKeyId - 1;
        if (currentPreKeyId <= 0) {
            return { exists: false, currentPreKeyId: 0 };
        }
        const preKeys = await keys.get('pre-key', [currentPreKeyId.toString()]);
        const exists = !!preKeys[currentPreKeyId.toString()];
        return { exists, currentPreKeyId };
    };
    const uploadPreKeysToServerIfRequired = async () => {
        try {
            let count = 0;
            const preKeyCount = await getAvailablePreKeysOnServer();
            if (preKeyCount === 0)
                count = INITIAL_PREKEY_COUNT;
            else
                count = MIN_PREKEY_COUNT;
            const { exists: currentPreKeyExists, currentPreKeyId } = await verifyCurrentPreKeyExists();
            logger.info(`${preKeyCount} pre-keys found on server`);
            logger.info(`Current prekey ID: ${currentPreKeyId}, exists in storage: ${currentPreKeyExists}`);
            const lowServerCount = preKeyCount <= count;
            const missingCurrentPreKey = !currentPreKeyExists && currentPreKeyId > 0;
            const shouldUpload = lowServerCount || missingCurrentPreKey;
            if (shouldUpload) {
                const reasons = [];
                if (lowServerCount)
                    reasons.push(`server count low (${preKeyCount})`);
                if (missingCurrentPreKey)
                    reasons.push(`current prekey ${currentPreKeyId} missing from storage`);
                logger.info(`Uploading PreKeys due to: ${reasons.join(', ')}`);
                await uploadPreKeys(count);
            }
            else {
                logger.info(`PreKey validation passed - Server: ${preKeyCount}, Current prekey ${currentPreKeyId} exists`);
            }
        }
        catch (error) {
            logger.error({ error }, 'Failed to check/upload pre-keys during initialization');

        }
    };
    const onMessageReceived = async (data) => {
        await noise.decodeFrame(data, frame => {

            lastDateRecv = new Date();
            if (!(frame instanceof Uint8Array) && logger.level === 'trace') {
                logger.trace({ xml: binaryNodeToString(frame), msg: 'recv xml' });
            }
            const anyTriggered = emitFrameCallbacks(ws, frame);
            if (!anyTriggered && !(frame instanceof Uint8Array) && logger.level === 'debug') {
                logger.debug({ unhandled: true, msgId: frame.attrs?.id, fromMe: false, frame }, 'communication recv');
            }
        });
    };
    const end = async (error) => {
        if (closed) {
            logger.trace({ trace: error?.stack }, 'connection already closed');
            return;
        }
        closed = true;
        keepAliveGeneration += 1;
        failConnectionReady(error);
        logger.info({ trace: error?.stack }, error ? 'connection errored' : 'connection closed');
        clearInterval(keepAliveReq);
        clearTimeout(qrTimer);
        refreshPairingQR = undefined;
        ws.removeAllListeners('close');
        ws.removeAllListeners('open');
        ws.removeAllListeners('message');
        signalRepository.close?.();
        if (!ws.isClosed && !ws.isClosing) {
            try {
                await ws.close();
            }
            catch { }
        }
        for (const handler of socketEndHandlers) {
            try {
                await handler(error);
            }
            catch (err) {
                logger.error({ err }, 'error in socket end handler');
            }
        }
        try {
            ev.flush();
        }
        catch (err) {
            logger.warn({ err }, 'failed to flush buffered events before close');
        }
        const statusCode = error?.output?.statusCode;
        const closeUpdate = {
            connection: 'close',
            reconnectDelayMs: statusCode === DisconnectReason.restartRequired ? 3000 : undefined,
            lastDisconnect: {
                error,
                date: new Date()
            }
        };
        if (error?.failure) {
            closeUpdate.accountFailure = error.failure;
            closeUpdate.accountStatus = buildAccountStatus({
                failure: error.failure,
                reachoutTimeLock: lastReachoutTimeLock,
                capping: lastMessageCap
            });
        }
        ev.emit('connection.update', closeUpdate);
        ev.removeAllListeners('connection.update');
        ev.destroy();
    };
    const waitForSocketOpen = async () => {
        if (ws.isOpen) {
            return;
        }
        if (ws.isClosed || ws.isClosing) {
            throw new Boom('Connection Closed', { statusCode: DisconnectReason.connectionClosed });
        }
        let onOpen;
        let onClose;
        await new Promise((resolve, reject) => {
            onOpen = () => resolve(undefined);
            onClose = mapWebSocketError(reject);
            ws.on('open', onOpen);
            ws.on('close', onClose);
            ws.on('error', onClose);
        }).finally(() => {
            ws.off('open', onOpen);
            ws.off('close', onClose);
            ws.off('error', onClose);
        });
    };
    const startKeepAliveRequest = () => {
        clearInterval(keepAliveReq);
        const generation = ++keepAliveGeneration;
        let lastTick = Date.now();
        keepAliveReq = setInterval(() => {
            const now = Date.now();
            const tickGap = now - lastTick;
            lastTick = now;
            if (!lastDateRecv || tickGap > keepAliveIntervalMs + 5000 || now < lastDateRecv.getTime()) {
                lastDateRecv = new Date(now);
            }
            const diff = now - lastDateRecv.getTime();

            if (diff > keepAliveIntervalMs + 5000) {
                void end(new Boom('Connection was lost', { statusCode: DisconnectReason.connectionLost }));
            }
            else if (ws.isOpen) {
                const id = generateMessageTag();
                const ping = {
                    tag: 'iq',
                    attrs: { id, to: S_WHATSAPP_NET, type: 'get', xmlns: 'w:p' },
                    content: [{ tag: 'ping', attrs: {} }]
                };
                Promise.all([waitForMessage(id, keepAliveIntervalMs + 5000), sendNode(ping)]).catch(err => {
                    logger.error({ trace: err.stack }, 'error in sending keep alive');
                    if (generation === keepAliveGeneration && !closed) {
                        void end(new Boom('Connection was lost', { statusCode: DisconnectReason.connectionLost }));
                    }
                });
            }
            else {
                logger.warn('keep alive called when WS not open');
            }
        }, keepAliveIntervalMs);
    };

    const sendPassiveIq = (tag) => query({
        tag: 'iq',
        attrs: {
            to: S_WHATSAPP_NET,
            xmlns: 'passive',
            type: 'set'
        },
        content: [{ tag, attrs: {} }]
    });

    const logout = async (msg) => {
        const jid = authState.creds.me?.id;
        if (jid) {
            await sendNode({
                tag: 'iq',
                attrs: {
                    to: S_WHATSAPP_NET,
                    type: 'set',
                    id: generateMessageTag(),
                    xmlns: 'md'
                },
                content: [
                    {
                        tag: 'remove-companion-device',
                        attrs: {
                            jid,
                            reason: 'user_initiated'
                        }
                    }
                ]
            });
        }
        void end(new Boom(msg || 'Intentional Logout', { statusCode: DisconnectReason.loggedOut }));
    };

    let pendingPairing;
    const clearPendingPairing = () => {
        if (pendingPairing?.timer) {
            clearTimeout(pendingPairing.timer);
        }
        pendingPairing = undefined;
    };

    const cancelPairingCode = () => {
        const wasPending = Boolean(pendingPairing);
        clearPendingPairing();
        return wasPending;
    };
    socketEndHandlers.push(clearPendingPairing);
    const requestPairingCode = async (phoneNumber, customPairingCode) => {
        // The WebSocket can be open before the Noise handshake finishes. Sending
        // companion_hello in that window goes out before transport encryption is
        // ready, so WhatsApp drops it and the code never reaches the phone.
        await waitForConnectionReady();
        if (pendingPairing) {
            const secondsLeft = Math.max(0, Math.ceil((pendingPairing.expiresAt - Date.now()) / 1000));
            throw new Boom('a pairing code is already pending; finish it, wait for it to expire, or call cancelPairingCode()', {
                statusCode: 409,
                data: { phoneNumber: pendingPairing.phoneNumber, secondsLeft }
            });
        }
        const normalizedNumber = String(phoneNumber ?? '').replace(/\D/g, '');
        if (normalizedNumber.startsWith('0') || normalizedNumber.length < 6 || normalizedNumber.length > 15) {
            throw new Boom('phoneNumber must be in international format: country code followed by the national number, digits only', {
                statusCode: 400,
                data: { phoneNumber }
            });
        }
        const pairingCode = customPairingCode ?? bytesToCrockford(randomBytes(5));
        const spoofAndroid = !!config.viewOnce?.spoofAndroid;
        if (customPairingCode && customPairingCode?.length !== 8) {
            throw new Error('Custom pairing code must be exactly 8 chars');
        }
        const previous = {
            me: authState.creds.me,
            pairingCode: authState.creds.pairingCode
        };
        const me = {
            id: jidEncode(normalizedNumber, 's.whatsapp.net'),
            name: '~'
        };
        const guardMs = pairingCodeTimeoutMs + PAIRING_RESPONSE_GRACE_MS;
        const timer = setTimeout(() => {
            logger.info({ phoneNumber: normalizedNumber }, 'pairing code expired without being used');
            pendingPairing = undefined;
        }, guardMs);
        timer.unref?.();
        pendingPairing = { phoneNumber: normalizedNumber, expiresAt: Date.now() + pairingCodeTimeoutMs, timer };
        authState.creds.pairingCode = pairingCode;
        authState.creds.me = me;
        ev.emit('creds.update', authState.creds);
        let response;
        const pairingPlatform = getPairingCodePlatform(browser, spoofAndroid);
        try {
            response = await query({
                tag: 'iq',
                attrs: {
                    to: S_WHATSAPP_NET,
                    type: 'set',
                    id: generateMessageTag(),
                    xmlns: 'md'
                },
                content: [
                    {
                        tag: 'link_code_companion_reg',
                        attrs: {
                            jid: me.id,
                            stage: 'companion_hello',
                            should_show_push_notification: 'true'
                        },
                        content: [
                            {
                                tag: 'link_code_pairing_wrapped_companion_ephemeral_pub',
                                attrs: {},
                                content: await generatePairingKey(pairingCode)
                            },
                            {
                                tag: 'companion_server_auth_key_pub',
                                attrs: {},
                                content: authState.creds.noiseKey.public
                            },
                            {
                                tag: 'companion_platform_id',
                                attrs: {},
                                content: pairingPlatform.id
                            },
                            {
                                tag: 'companion_platform_display',
                                attrs: {},
                                content: pairingPlatform.display
                            },
                            {
                                tag: 'link_code_pairing_nonce',
                                attrs: {},
                                content: spoofAndroid ? new Uint8Array(0) : new Uint8Array(1)
                            }
                        ]
                    }
                ]
            });
        }
        catch (error) {
            clearPendingPairing();
            if (authState.creds.pairingCode === pairingCode && authState.creds.me === me) {
                authState.creds.pairingCode = previous.pairingCode;
                authState.creds.me = previous.me;
                ev.emit('creds.update', authState.creds);
            }
            throw error;
        }

        if (!response) {
            clearPendingPairing();
            throw new Boom('the server never answered the pairing request', {
                statusCode: DisconnectReason.timedOut,
                data: { phoneNumber: normalizedNumber }
            });
        }
        const registration = getBinaryNodeChild(response, 'link_code_companion_reg');
        const pairingRef = registration && getBinaryNodeChild(registration, 'link_code_pairing_ref');
        if (!pairingRef?.content) {
            clearPendingPairing();
            throw new Boom('the server accepted the pairing request without registering it', {
                statusCode: 500,
                data: { response: binaryNodeToString(response) }
            });
        }
        logger.info({
            phoneNumber: normalizedNumber,
            refLength: pairingRef.content.length,
            stage: registration.attrs?.stage
        }, 'pairing code registered with the server');
        return pairingCode;
    };
    async function generatePairingKey(pairingCode) {
        const salt = randomBytes(32);
        const randomIv = randomBytes(16);
        const key = await derivePairingCodeKey(pairingCode, salt);
        const ciphered = aesEncryptCTR(authState.creds.pairingEphemeralKeyPair.public, key, randomIv);
        return Buffer.concat([salt, randomIv, ciphered]);
    }
    const sendWAMBuffer = (wamBuffer) => {
        return query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                id: generateMessageTag(),
                xmlns: 'w:stats'
            },
            content: [
                {
                    tag: 'add',
                    attrs: { t: Math.round(Date.now() / 1000) + '' },
                    content: wamBuffer
                }
            ]
        });
    };
    ws.on('message', onMessageReceived);
    ws.on('open', async () => {
        try {
            await validateConnection();
        }
        catch (err) {
            logger.error({ err }, 'error in validating connection');
            void end(err);
        }
    });
    ws.on('error', mapWebSocketError(end));
    ws.on('close', () => void end(new Boom('Connection Terminated', { statusCode: DisconnectReason.connectionClosed })));

    ws.on('CB:xmlstreamend', () => void end(new Boom('Connection Terminated by Server', { statusCode: DisconnectReason.connectionClosed })));

    ws.on('CB:iq,type:set,pair-device', async (stanza) => {
        markConnectionReady();
        const iq = {
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'result',
                id: stanza.attrs.id
            }
        };
        await sendNode(iq);
        const pairDeviceNode = getBinaryNodeChild(stanza, 'pair-device');
        const refNodes = getBinaryNodeChildren(pairDeviceNode, 'ref');
        const noiseKeyB64 = Buffer.from(creds.noiseKey.public).toString('base64');
        const identityKeyB64 = Buffer.from(creds.signedIdentityKey.public).toString('base64');
        const spoofAndroid = !!config.viewOnce?.spoofAndroid;
        let currentRef;
        const renderQR = (ref) => {
            const qr = buildPairingQRData(ref, noiseKeyB64, identityKeyB64, creds.advSecretKey, browser, spoofAndroid);
            ev.emit('connection.update', { qr });
        };
        refreshPairingQR = () => {
            if (currentRef && ws.isOpen) {
                renderQR(currentRef);
            }
        };
        let qrMs = qrTimeout || 60000;
        const genPairQR = () => {
            if (!ws.isOpen) {
                return;
            }
            const refNode = refNodes.shift();
            if (!refNode) {
                void end(new Boom('QR refs attempts ended', { statusCode: DisconnectReason.timedOut }));
                return;
            }
            currentRef = refNode.content.toString('utf-8');
            renderQR(currentRef);
            qrTimer = setTimeout(genPairQR, qrMs);
            qrMs = qrTimeout || 20000;
        };
        genPairQR();
    });

    ws.on('CB:notification,type:companion_reg_refresh', (node) => {
        if (!getBinaryNodeChild(node, 'companion_reg_refresh') && !getBinaryNodeChild(node, 'pair-device-rotate-qr')) {
            logger.warn({ attrs: node.attrs }, 'companion_reg_refresh without an expected child, ignoring');
            return;
        }
        if (creds.me) {
            logger.debug('ignoring companion_reg_refresh: pairing already completed or in progress');
            return;
        }
        creds.advSecretKey = randomBytes(32).toString('base64');
        ev.emit('creds.update', { advSecretKey: creds.advSecretKey });
        logger.info('rotated adv secret on companion_reg_refresh');
        refreshPairingQR?.();
    });

    ws.on('CB:iq,,pair-success', async (stanza) => {
        logger.debug('pair success recv');
        try {
            updateServerTimeOffset(stanza);
            clearPendingPairing();
            const { reply, creds: updatedCreds, canonical } = configureSuccessfulPairing(stanza, creds);
            if (canonical?.present) {
                if (canonical.decrypted) {
                    logger.info({
                        version: canonical.version,
                        algorithm: canonical.algorithm,
                        fbid: canonical.payload.fbid,
                        hasAccessToken: Boolean(canonical.payload.accessToken)
                    }, 'decrypted canonical registration nonce');
                }
                else {
                    logger.warn({
                        version: canonical.version,
                        algorithm: canonical.algorithm,
                        error: canonical.error
                    }, 'failed to decrypt canonical registration nonce');
                }
            }
            logger.info({ me: updatedCreds.me, platform: updatedCreds.platform }, 'pairing configured successfully, expect to restart the connection...');
            ev.emit('creds.update', updatedCreds);
            ev.emit('connection.update', { isNewLogin: true, qr: undefined });
            await sendNode(reply);
            void sendUnifiedSession();
        }
        catch (error) {
            logger.info({ trace: error.stack }, 'error in pairing');
            void end(error);
        }
    });

    ws.on('CB:success', async (node) => {
        markConnectionReady();
        try {
            updateServerTimeOffset(node);
            await uploadPreKeysToServerIfRequired();
            await sendPassiveIq('active');

            try {
                await digestKeyBundle();
            }
            catch (e) {
                logger.warn({ e }, 'failed to run digest after login');
            }
        }
        catch (err) {
            logger.warn({ err }, 'failed to send initial passive iq');
        }
        logger.info('opened connection to WA');
        clearTimeout(qrTimer);
        ev.emit('creds.update', { me: { ...authState.creds.me, lid: node.attrs.lid } });
        lastAccountFailure = null;
        ev.emit('connection.update', { connection: 'open' });
        void sendUnifiedSession();
        if (node.attrs.lid && authState.creds.me?.id) {
            const myLID = node.attrs.lid;
            process.nextTick(async () => {
                try {
                    const myPN = authState.creds.me.id;

                    await signalRepository.lidMapping.storeLIDPNMappings([{ lid: myLID, pn: myPN }]);

                    const { user, device } = jidDecode(myPN);
                    await authState.keys.set({
                        'device-list': {
                            [user]: [device?.toString() || '0']
                        }
                    });

                    await signalRepository.migrateSession(myPN, myLID);
                    logger.info({ myPN, myLID }, 'Own LID session created successfully');
                }
                catch (error) {
                    logger.error({ error, lid: myLID }, 'Failed to create own LID session');
                }
            });
        }
    });
    ws.on('CB:stream:error', (node) => {
        const [reasonNode] = getAllBinaryNodeChildren(node);
        logger.error({ reasonNode, fullErrorNode: node }, 'stream errored out');
        const { reason, statusCode } = getErrorCodeFromStreamError(node);
        void end(new Boom(`Stream Errored (${reason})`, { statusCode, data: reasonNode || node }));
    });

    ws.on('CB:failure', (node) => {
        const failure = parseAccountFailure(node);
        lastAccountFailure = failure;
        ev.emit('account.failure', failure);
        const error = new Boom('Connection Failure', {
            statusCode: failure.reason,
            data: {
                ...(node.attrs || {}),
                failure
            }
        });
        error.failure = failure;
        void end(error);
    });
    ws.on('CB:ib,,downgrade_webclient', () => {
        void end(new Boom('Multi-device beta not joined', { statusCode: DisconnectReason.multideviceMismatch }));
    });
    ws.on('CB:ib,,offline_preview', async (node) => {
        logger.info('offline preview received', JSON.stringify(node));
        await sendNode({
            tag: 'ib',
            attrs: {},
            content: [{ tag: 'offline_batch', attrs: { count: '100' } }]
        });
    });
    ws.on('CB:ib,,edge_routing', (node) => {
        const edgeRoutingNode = getBinaryNodeChild(node, 'edge_routing');
        const routingInfo = getBinaryNodeChild(edgeRoutingNode, 'routing_info');
        if (routingInfo?.content) {
            authState.creds.routingInfo = Buffer.from(routingInfo?.content);
            ev.emit('creds.update', authState.creds);
        }
    });
    let didStartBuffer = false;
    process.nextTick(() => {
        if (creds.me?.id) {

            ev.buffer();
            didStartBuffer = true;
        }
        ev.emit('connection.update', { connection: 'connecting', receivedPendingNotifications: false, qr: undefined });
    });

    ws.on('CB:ib,,offline', (node) => {
        const child = getBinaryNodeChild(node, 'offline');
        const offlineNotifs = +(child?.attrs.count || 0);
        logger.info(`handled ${offlineNotifs} offline messages/notifications`);
        if (didStartBuffer) {
            ev.flush();
            logger.trace('flushed events for initial buffer');
        }
        ev.emit('connection.update', { receivedPendingNotifications: true });
    });

    ev.on('creds.update', update => {
        const name = update.me?.name;

        if (typeof name === 'string' && creds.me?.name !== name) {
            logger.debug({ name }, 'updated pushName');
            sendNode({
                tag: 'presence',
                attrs: { name: name }
            }).catch(err => {
                logger.warn({ trace: err.stack }, 'error in sending presence update on name change');
            });
        }
        Object.assign(creds, update);
    });
    const updateServerTimeOffset = ({ attrs }) => {
        const tValue = attrs?.t;
        if (!tValue) {
            return;
        }
        const parsed = Number(tValue);
        if (Number.isNaN(parsed) || parsed <= 0) {
            return;
        }
        const localMs = Date.now();
        serverTimeOffsetMs = parsed * 1000 - localMs;
        logger.debug({ offset: serverTimeOffsetMs }, 'calculated server time offset');
    };
    const getUnifiedSessionId = () => {
        const offsetMs = 3 * TimeMs.Day;
        const now = Date.now() + serverTimeOffsetMs;
        const id = (now + offsetMs) % TimeMs.Week;
        return id.toString();
    };
    const sendUnifiedSession = async () => {
        if (!ws.isOpen) {
            return;
        }
        const node = {
            tag: 'ib',
            attrs: {},
            content: [
                {
                    tag: 'unified_session',
                    attrs: {
                        id: getUnifiedSessionId()
                    }
                }
            ]
        };
        try {
            await sendNode(node);
        }
        catch (error) {
            logger.debug({ error }, 'failed to send unified_session telemetry');
        }
    };
    const registerSocketEndHandler = (handler) => {
        socketEndHandlers.push(handler);
    };

    const fetchAccountReachoutTimelock = async () => {
        const queryResult = await executeWMexQuery({}, QueryIds.REACHOUT_TIMELOCK, XWAPaths.xwa2_fetch_account_reachout_timelock, query, generateMessageTag);
        const result = parseReachoutTimelock(queryResult);
        lastReachoutTimeLock = result;
        ev.emit('connection.update', { reachoutTimeLock: result });
        return result;
    };

    const fetchNewChatMessageCap = async () => {
        const response = await executeWMexQuery({ input: { type: 'INDIVIDUAL_NEW_CHAT_THREAD' } }, QueryIds.MESSAGE_CAPPING_INFO, XWAPaths.xwa2_message_capping_info, query, generateMessageTag);
        const result = parseNewChatMessageCap(response);
        lastMessageCap = result;
        return result;
    };

    const getAccountStatus = async ({ refresh = true } = {}) => {
        if (refresh && !lastAccountFailure) {
            const results = await Promise.allSettled([
                fetchAccountReachoutTimelock(),
                fetchNewChatMessageCap()
            ]);
            if (results[0].status === 'fulfilled') {
                lastReachoutTimeLock = results[0].value;
            }
            if (results[1].status === 'fulfilled') {
                lastMessageCap = results[1].value;
            }
        }
        return buildAccountStatus({
            failure: lastAccountFailure,
            reachoutTimeLock: lastReachoutTimeLock,
            capping: lastMessageCap
        });
    };
    const getAccountFailure = () => lastAccountFailure;
    const clearAccountFailure = () => {
        lastAccountFailure = null;
    };
    ev.on('connection.update', (update) => {
        if (update?.reachoutTimeLock) {
            lastReachoutTimeLock = parseReachoutTimelock(update.reachoutTimeLock);
        }
    });
    return {
        type: 'md',
        ws,
        ev,
        getStatus: () => (ws.isOpen ? 'open' : 'close'),
        authState: { creds, keys },
        signalRepository,
        get user() {
            return authState.creds.me;
        },
        generateMessageTag,
        query,
        waitForMessage,
        waitForSocketOpen,
        sendRawMessage,
        sendNode,
        logout,
        end,
        registerSocketEndHandler,
        onUnexpectedError,
        uploadPreKeys,
        uploadPreKeysToServerIfRequired,
        digestKeyBundle,
        rotateSignedPreKey,
        requestPairingCode,
        cancelPairingCode,
        updateServerTimeOffset,
        sendUnifiedSession,
        wamBuffer: publicWAMBuffer,

        waitForConnectionUpdate: bindWaitForConnectionUpdate(ev),
        sendWAMBuffer,
        executeUSyncQuery,
        onWhatsApp,
        onWhatsAppUsername,
        getUsernames,
        getLIDForUsername,
        getUsernameForLID,
        fetchAccountReachoutTimelock,
        fetchNewChatMessageCap,
        getAccountStatus,
        getAccountFailure,
        clearAccountFailure
    };
};

function mapWebSocketError(handler) {
    return (error) => {
        handler(new Boom(`WebSocket Error (${error?.message})`, { statusCode: getCodeFromWSError(error), data: error }));
    };
}

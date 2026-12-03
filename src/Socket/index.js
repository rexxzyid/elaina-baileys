/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { DEFAULT_CONNECTION_CONFIG } from '../Defaults/index.js';
import { ensureAuthCreds } from '../Utils/auth-utils.js';
import { prepareModernMessageContent } from '../Utils/modern-messages.js';
import { makeNewsletterStatusFetcher, makeNewsletterStatusUpdatesFetcher, makeNewsletterStatusReactionSender, makeNewsletterStatusRevokeSender, makeNewsletterStatusSender } from '../Utils/newsletter-status.js';
import { bindVoiceRecognition } from '../Utils/voice-recognition.js';
import { makeCommunitiesSocket } from './communities.js';

const makeWASocket = (config) => {
    const newConfig = {
        ...DEFAULT_CONNECTION_CONFIG,
        ...config
    };
    ensureAuthCreds(newConfig.auth?.creds);
    let releaseSession;
    try {
        releaseSession = newConfig.auth?.acquireSessionLock?.();
        const sock = makeCommunitiesSocket(newConfig);
        if (releaseSession) {
            sock.registerSocketEndHandler(() => releaseSession());
        }
        bindVoiceRecognition(sock, newConfig);
        const sendMessage = sock.sendMessage.bind(sock);
        sock.sendMessage = (jid, content, options = {}) => sendMessage(jid, prepareModernMessageContent(content), options);
        sock.sendNewsletterStatus = makeNewsletterStatusSender(sock, newConfig);
        sock.sendNewsletterStatusReaction = makeNewsletterStatusReactionSender(sock);
        sock.revokeNewsletterStatus = makeNewsletterStatusRevokeSender(sock);
        sock.getNewsletterStatuses = makeNewsletterStatusFetcher(sock);
        sock.getNewsletterStatusUpdates = makeNewsletterStatusUpdatesFetcher(sock);
        if (newConfig.AnchorGuard) {
            import('@rexxhayanasi/elaina-anchorguard')
                .then(({ createAntiBugGuard }) => {
                    sock.anchorGuard = createAntiBugGuard(sock, { logger: sock.logger, ...(newConfig.AnchorGuardConfig || {}) });
                })
                .catch((error) => {
                    sock.logger?.warn?.({ error: error.message }, 'AnchorGuard diaktifkan tapi paket @rexxhayanasi/elaina-anchorguard belum terpasang. Jalankan: npm install @rexxhayanasi/elaina-anchorguard');
                });
        }
        return sock;
    }
    catch (error) {
        releaseSession?.();
        throw error;
    }
};
export default makeWASocket;

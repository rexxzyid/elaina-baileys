/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export type WACallUpdateType = 'offer' | 'ringing' | 'preaccept' | 'transport' | 'relaylatency' | 'timeout' | 'reject' | 'accept' | 'terminate';
export type WACallEvent = {
    chatId: string;
    from: string;
    callerPn?: string;
    isGroup?: boolean;
    groupJid?: string;
    id: string;
    date: Date;
    isVideo?: boolean;
    silenceReason?: string;
    isVoiceChat?: boolean;
    status: WACallUpdateType;
    offline: boolean;
    latencyMs?: number;
};
export type CallStanzaAck = 'baileys' | 'handled';
export type CallStanzaDecision = {
    ack: CallStanzaAck;
};
export type CallStanzaHandler = (node: import('../WABinary/index.js').BinaryNode) => CallStanzaDecision | undefined | void | Promise<CallStanzaDecision | undefined | void>;

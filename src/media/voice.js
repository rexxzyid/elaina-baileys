import { downloadContentFromMessage } from './wa-media.js';
import { normalizeMessageContent } from '../messages/build.js';
import { areJidsSameUser, isJidGroup, jidNormalizedUser } from '../WABinary/index.js';

const DEFAULT_MAX_DURATION = 60;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

const streamToBuffer = async (stream, maxBytes) => {
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
        const buffer = Buffer.from(chunk);
        total += buffer.length;
        if (maxBytes && total > maxBytes) {
            throw new Error('voice message exceeds maxBytes');
        }
        chunks.push(buffer);
    }
    return Buffer.concat(chunks);
};

const COMBINING_MARKS = /[\u0300-\u036f\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed\u08d3-\u08ff\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe00-\ufe0f\ufe20-\ufe2f]/g;
const WORD_CHAR = /[0-9A-Za-z\u00c0-\u02af\u0370-\u03ff\u0400-\u052f\u0531-\u0556\u0561-\u0587\u0590-\u06ff\u0750-\u077f\u0900-\u0dff\u0e00-\u0eff\u0f00-\u0fff\u1000-\u109f\u10a0-\u10ff\u1100-\u11ff\u1200-\u137f\u1e00-\u1fff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/;
const NON_WORD_CHAR = /[\u00d7\u00f7\u037e\u05be\u05c0\u05c3\u05c6\u05f3\u05f4\u060c\u061b\u061f\u066a-\u066d\u06d4\u06dd\u06de\u06e9]/;
const LATIN_FOLD = {
    à: 'a', á: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a', ā: 'a', ă: 'a', ą: 'a',
    ç: 'c', ć: 'c', ĉ: 'c', ċ: 'c', č: 'c', ď: 'd', đ: 'd',
    è: 'e', é: 'e', ê: 'e', ë: 'e', ē: 'e', ĕ: 'e', ė: 'e', ę: 'e', ě: 'e',
    ĝ: 'g', ğ: 'g', ġ: 'g', ģ: 'g', ĥ: 'h', ħ: 'h',
    ì: 'i', í: 'i', î: 'i', ï: 'i', ĩ: 'i', ī: 'i', ĭ: 'i', į: 'i', ı: 'i',
    ĵ: 'j', ķ: 'k', ĺ: 'l', ļ: 'l', ľ: 'l', ŀ: 'l', ł: 'l',
    ñ: 'n', ń: 'n', ņ: 'n', ň: 'n',
    ò: 'o', ó: 'o', ô: 'o', õ: 'o', ö: 'o', ø: 'o', ō: 'o', ŏ: 'o', ő: 'o',
    ŕ: 'r', ŗ: 'r', ř: 'r', ś: 's', ŝ: 's', ş: 's', š: 's', ß: 'ss',
    ţ: 't', ť: 't', ŧ: 't',
    ù: 'u', ú: 'u', û: 'u', ü: 'u', ũ: 'u', ū: 'u', ŭ: 'u', ů: 'u', ű: 'u', ų: 'u',
    ŵ: 'w', ý: 'y', ÿ: 'y', ŷ: 'y', ź: 'z', ż: 'z', ž: 'z'
};
const LATIN_CHARS = new RegExp(`[${Object.keys(LATIN_FOLD).join('')}]`, 'gi');

const foldVoiceText = value => {
    let folded = value;
    if (typeof folded.normalize === 'function') {
        try {
            folded = folded.normalize('NFKD');
        }
        catch {
            folded = value;
        }
    }
    return folded
        .replace(COMBINING_MARKS, '')
        .replace(LATIN_CHARS, char => LATIN_FOLD[char] || LATIN_FOLD[char.toLowerCase()] || char)
        .replace(/[ßẞ]/g, 'ss');
};

export const normalizeVoiceText = value => {
    const folded = foldVoiceText(String(value ?? ''));
    let result = '';
    let pendingSpace = false;
    for (const char of folded) {
        if (WORD_CHAR.test(char) && !NON_WORD_CHAR.test(char)) {
            if (pendingSpace && result) {
                result += ' ';
            }
            pendingSpace = false;
            result += char;
        }
        else {
            pendingSpace = true;
        }
    }
    return result.toLowerCase().replace(/\s+/g, ' ').trim();
};

export const matchVoiceWakePhrase = (transcript, phrases = []) => {
    const normalizedTranscript = normalizeVoiceText(transcript);
    if (!normalizedTranscript) {
        return null;
    }
    const candidates = [...new Map((Array.isArray(phrases) ? phrases : [phrases])
        .map(phrase => ({ raw: String(phrase ?? '').trim(), normalized: normalizeVoiceText(phrase) }))
        .filter(phrase => phrase.normalized)
        .map(phrase => [phrase.normalized, phrase])).values()]
        .sort((a, b) => b.normalized.length - a.normalized.length);
    for (const phrase of candidates) {
        const index = ` ${normalizedTranscript} `.indexOf(` ${phrase.normalized} `);
        if (index >= 0) {
            return {
                phrase: phrase.raw,
                normalizedPhrase: phrase.normalized,
                normalizedTranscript
            };
        }
    }
    return null;
};

export const removeVoiceWakePhrase = (transcript, wakePhrase) => {
    const normalizedTranscript = normalizeVoiceText(transcript);
    const normalizedPhrase = normalizeVoiceText(wakePhrase);
    if (!normalizedPhrase) {
        return normalizedTranscript;
    }
    const words = normalizedTranscript.split(' ');
    const phraseWords = normalizedPhrase.split(' ');
    for (let index = 0; index <= words.length - phraseWords.length; index += 1) {
        if (phraseWords.every((word, offset) => words[index + offset] === word)) {
            words.splice(index, phraseWords.length);
            break;
        }
    }
    return words.join(' ').trim();
};

const getVoiceSenderJid = message => jidNormalizedUser(message?.key?.participantAlt ||
    message?.key?.participant ||
    message?.key?.remoteJidAlt ||
    message?.key?.remoteJid);

const isQuotedToSelf = async ({ message, audioMessage, meId, meLid, getMessage }) => {
    const contextInfo = audioMessage?.contextInfo;
    if (!contextInfo?.quotedMessage && !contextInfo?.stanzaId) {
        return false;
    }
    const quotedAuthor = contextInfo.participantAlt || contextInfo.participant;
    if (quotedAuthor && (areJidsSameUser(quotedAuthor, meId) || areJidsSameUser(quotedAuthor, meLid))) {
        return true;
    }
    if (!contextInfo.stanzaId || typeof getMessage !== 'function') {
        return false;
    }
    const target = await getMessage({
        remoteJid: message.key.remoteJid,
        remoteJidAlt: message.key.remoteJidAlt,
        participant: quotedAuthor,
        id: contextInfo.stanzaId
    });
    return target?.key?.fromMe === true;
};

const normalizeTranscriptionResult = value => {
    if (typeof value === 'string') {
        return { text: value };
    }
    if (value && typeof value === 'object') {
        return {
            ...value,
            text: String(value.text ?? value.transcript ?? '')
        };
    }
    return { text: '' };
};

const getWakePhrases = async (voiceRecognition, context) => {
    const staticPhrases = Array.isArray(voiceRecognition.wakePhrases)
        ? voiceRecognition.wakePhrases
        : voiceRecognition.wakePhrases
            ? [voiceRecognition.wakePhrases]
            : [];
    const dynamicPhrases = typeof voiceRecognition.getWakePhrases === 'function'
        ? await voiceRecognition.getWakePhrases(context)
        : [];
    return [...new Set([
        ...staticPhrases,
        ...(Array.isArray(dynamicPhrases) ? dynamicPhrases : dynamicPhrases ? [dynamicPhrases] : [])
    ].map(value => String(value ?? '').trim()).filter(Boolean))];
};

export const bindVoiceRecognition = (sock, config = {}, dependencies = {}) => {
    const voiceRecognition = config.voiceRecognition;
    if (!voiceRecognition?.enabled || typeof voiceRecognition.transcribe !== 'function') {
        return () => undefined;
    }
    const downloadContent = dependencies.downloadContentFromMessage || downloadContentFromMessage;
    const getMessage = config.getMessage;
    const logger = config.logger;
    const handler = async ({ messages, type }) => {
        if (type !== 'notify') {
            return;
        }
        for (const message of messages || []) {
            try {
                if (
                       !message?.message ||
                          (message.key?.fromMe && !voiceRecognition.allowFromMe)
                         ) {
                          continue
                      }
                const content = normalizeMessageContent(message.message);
                const audioMessage = content?.audioMessage;
                if (!audioMessage) {
                    continue;
                }
                if ((voiceRecognition.pttOnly ?? true) && !audioMessage.ptt) {
                    continue;
                }
                const maxDuration = Number.isFinite(voiceRecognition.maxDuration)
                    ? Math.max(0, Number(voiceRecognition.maxDuration))
                    : DEFAULT_MAX_DURATION;
                if (maxDuration && Number(audioMessage.seconds || 0) > maxDuration) {
                    continue;
                }
                const chatJid = jidNormalizedUser(message.key.remoteJid);
                const senderJid = getVoiceSenderJid(message);
                const context = {
                    message,
                    audioMessage,
                    chatJid,
                    senderJid,
                    isGroup: isJidGroup(chatJid)
                };
                if (typeof voiceRecognition.shouldProcess === 'function' && !(await voiceRecognition.shouldProcess(context))) {
                    continue;
                }
                const maxBytes = Number.isFinite(voiceRecognition.maxBytes)
                    ? Math.max(0, Number(voiceRecognition.maxBytes))
                    : DEFAULT_MAX_BYTES;
                const declaredBytes = Number(audioMessage.fileLength?.toString?.() || audioMessage.fileLength || 0);
                if (maxBytes && declaredBytes > maxBytes) {
                    continue;
                }
                const stream = await downloadContent(audioMessage, 'audio', voiceRecognition.downloadOptions || {});
                const buffer = await streamToBuffer(stream, maxBytes);
                const transcription = normalizeTranscriptionResult(await voiceRecognition.transcribe({
                    ...context,
                    buffer,
                    mimetype: audioMessage.mimetype || 'audio/ogg; codecs=opus'
                }));
                const transcript = transcription.text.trim();
                if (!transcript) {
                    continue;
                }
                const meId = sock.authState?.creds?.me?.id;
                const meLid = sock.authState?.creds?.me?.lid;
                const quoted = (voiceRecognition.allowQuotedActivation ?? true)
                    ? await isQuotedToSelf({ message, audioMessage, meId, meLid, getMessage })
                    : false;
                const phrases = quoted ? [] : await getWakePhrases(voiceRecognition, context);
                const wake = quoted ? null : matchVoiceWakePhrase(transcript, phrases);
                const activation = quoted ? 'quoted' : wake ? 'wake-phrase' : null;
                const commandText = wake
                    ? removeVoiceWakePhrase(transcript, wake.normalizedPhrase)
                    : normalizeVoiceText(transcript);
                const event = {
                    ...context,
                    ...transcription,
                    transcript,
                    commandText,
                    activation,
                    wakePhrase: wake?.phrase || null
                };
                sock.ev.emit('voice.transcription', event);
                if (activation) {
                    sock.ev.emit('voice.command', event);
                }
            }
            catch (error) {
                logger?.warn({ err: error, key: message?.key }, 'voice recognition failed');
            }
        }
    };
    sock.ev.on('messages.upsert', handler);
    return () => sock.ev.off('messages.upsert', handler);
};

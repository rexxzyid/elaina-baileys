/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { QueryIds } from '../Types/Mex.js';
import { getBinaryNodeChild, S_WHATSAPP_NET } from '../WABinary/index.js';
const wMexQuery = (variables, queryId, query, generateMessageTag) => {
    return query({
        tag: 'iq',
        attrs: {
            id: generateMessageTag(),
            type: 'get',
            to: S_WHATSAPP_NET,
            xmlns: 'w:mex'
        },
        content: [
            {
                tag: 'query',
                attrs: { query_id: queryId },
                content: Buffer.from(JSON.stringify({ variables }), 'utf-8')
            }
        ]
    });
};
const argoError = (queryId, dataPath, message) => new Boom(`Failed to parse Argo MEX response (${dataPath || queryId}): ${message}`, {
    statusCode: 502,
    data: { queryId, dataPath }
});
export const parseArgoAdminCapabilities = (content, queryId, dataPath) => {
    const fail = (message) => { throw argoError(queryId, dataPath, message); };
    if (!Buffer.isBuffer(content) || !content.length) fail('empty payload');
    const label = (buf, state) => {
        let value = 0n;
        let shift = 0n;
        while (state.pos < buf.length) {
            const byte = buf[state.pos++];
            value |= BigInt(byte & 0x7f) << shift;
            if (!(byte & 0x80)) {
                const signed = (value >> 1n) ^ -(value & 1n);
                if (signed > BigInt(Number.MAX_SAFE_INTEGER) || signed < BigInt(Number.MIN_SAFE_INTEGER)) fail('label out of range');
                return Number(signed);
            }
            shift += 7n;
            if (shift > 63n) fail('label too long');
        }
        fail('truncated label');
    };
    const state = { pos: 0 };
    label(content, state);
    const blocks = [];
    let core = null;
    while (state.pos < content.length) {
        const length = label(content, state);
        if (length < 0 || state.pos + length > content.length) fail('invalid block length');
        const segment = content.subarray(state.pos, state.pos + length);
        state.pos += length;
        if (state.pos === content.length) core = segment;
        else blocks.push(segment);
    }
    if (!core || !blocks.length) fail('missing string block or core');
    const strings = Buffer.concat(blocks);
    let stringPos = 0;
    const seen = [];
    const readString = (length) => {
        if (length < -2) {
            const value = seen[-length - 3];
            if (typeof value !== 'string') fail('unknown string backreference');
            return value;
        }
        if (length < 0 || stringPos + length > strings.length) fail('invalid string length');
        const value = strings.subarray(stringPos, stringPos + length).toString('utf-8');
        stringPos += length;
        seen.push(value);
        return value;
    };
    const coreState = { pos: 0 };
    const next = () => label(core, coreState);
    if (next() !== 0 || next() !== 0) fail('unexpected nullable marker');
    const count = next();
    if (count < 0 || count > 10000) fail('invalid capabilities length');
    const capabilities = Array.from({ length: count }, () => readString(next()));
    const id = readString(next());
    while (coreState.pos < core.length) {
        if (next() !== -2) fail('unexpected trailing core label');
    }
    if (stringPos !== strings.length) fail('unconsumed string block bytes');
    return { data: { [dataPath]: { capabilities, id } } };
};
export const parseArgoNewsletterMetadata = (content, queryId, dataPath) => {
    const raw = Buffer.isBuffer(content) ? content.toString('latin1') : String(content ?? '');
    const match = raw.match(/120363\d{12}@newsletter/);
    if (!match) throw argoError(queryId, dataPath, 'newsletter id not found in Argo payload');
    return { data: { [dataPath]: { id: match[0] } } };
};
const parseMexResult = (content, queryId, dataPath, format) => {
    if (format === 'argo') {
        if (queryId === QueryIds.ADMIN_CAPABILITIES) return parseArgoAdminCapabilities(content, queryId, dataPath);
        if (queryId === QueryIds.METADATA) return parseArgoNewsletterMetadata(content, queryId, dataPath);
        throw argoError(queryId, dataPath, 'unsupported Argo schema for this query');
    }
    const raw = Buffer.isBuffer(content) ? content.toString('utf-8') : String(content);
    const starts = [raw.indexOf('{'), raw.indexOf('[')].filter(index => index >= 0);
    const start = starts.length ? Math.min(...starts) : -1;
    if (start >= 0) {
        try {
            return JSON.parse(raw.slice(start));
        }
        catch {}
    }
    const preview = raw.slice(0, 80).replace(/[^\x20-\x7e]/g, '.');
    throw new Boom(`Failed to parse MEX response (${dataPath || queryId}): ${preview}`, {
        statusCode: 502,
        data: { queryId, dataPath, preview }
    });
};
export const executeWMexQuery = async (variables, queryId, dataPath, query, generateMessageTag) => {
    const result = await wMexQuery(variables, queryId, query, generateMessageTag);
    const child = getBinaryNodeChild(result, 'result');
    if (child?.content) {
        const data = parseMexResult(child.content, queryId, dataPath, child.attrs?.format);
        if (data.errors && data.errors.length > 0) {
            const errorMessages = data.errors.map((err) => err.message || 'Unknown error').join(', ');
            const firstError = data.errors[0];
            const errorCode = firstError.extensions?.error_code || 400;
            throw new Boom(`GraphQL server error: ${errorMessages} (${dataPath || queryId})`, {
                statusCode: errorCode,
                data: { ...firstError, queryId, sent: variables }
            });
        }
        const response = dataPath ? data?.data?.[dataPath] : data?.data;
        if (typeof response !== 'undefined') {
            return response;
        }
    }
    const action = (dataPath || '').startsWith('xwa2_')
        ? dataPath.substring(5).replace(/_/g, ' ')
        : dataPath?.replace(/_/g, ' ');
    throw new Boom(`Failed to ${action}, unexpected response structure.`, { statusCode: 400, data: result });
};

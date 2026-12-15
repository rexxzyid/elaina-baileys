/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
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
const parseMexResult = (content, queryId, dataPath) => {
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
        const data = parseMexResult(child.content, queryId, dataPath);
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

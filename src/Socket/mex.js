/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { QueryIds } from '../Types/Mex.js';
import { ArgoWire, decodeArgoMessage, decodeArgoWireTypeStore, parseArgoHeader, sliceArgoMessage } from '../protocol/argo.js';
import { getBinaryNodeChild, S_WHATSAPP_NET } from '../WABinary/index.js';
const argoSchemas = new Map();
const makeAdminCapabilitiesSchema = (dataPath = 'xwa2_newsletter_admin') => ArgoWire.executionResult(
    ArgoWire.record([
        ArgoWire.field(dataPath, ArgoWire.nullable(ArgoWire.record([
            ArgoWire.field('capabilities', ArgoWire.array(ArgoWire.block(ArgoWire.string(), 'XWA2NewsletterAdminCapability', true))),
            ArgoWire.field('id', ArgoWire.block(ArgoWire.string(), 'ID', true))
        ])))
    ])
);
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
const argoError = (queryId, dataPath, message, extra) => new Boom(`Failed to parse Argo MEX response (${dataPath || queryId || 'unknown'}): ${message}`, {
    statusCode: 502,
    data: { queryId, dataPath, ...(extra || {}) }
});
const wrapArgoDecode = (queryId, dataPath, fn) => {
    try {
        return fn();
    }
    catch (error) {
        if (error instanceof Boom) throw error;
        throw argoError(queryId, dataPath, error?.message || String(error));
    }
};
export const registerArgoSchema = (key, wireType, options = {}) => {
    if (typeof key !== 'string' || !key.length) {
        throw new TypeError('Argo schema key must be a non-empty string');
    }
    if (!wireType || typeof wireType !== 'object' || typeof wireType.type !== 'string') {
        throw new TypeError('Argo schema must be a valid WireType object');
    }
    const schema = options.wrapExecutionResult ? ArgoWire.executionResult(wireType) : wireType;
    argoSchemas.set(key, schema);
    return schema;
};
export const unregisterArgoSchema = (key) => argoSchemas.delete(key);
export const getArgoSchema = (queryId, dataPath) => {
    if (queryId && argoSchemas.has(queryId)) return argoSchemas.get(queryId);
    if (dataPath && argoSchemas.has(dataPath)) return argoSchemas.get(dataPath);
    return undefined;
};
export const loadArgoWireTypeStore = (input, aliasMap) => {
    const store = decodeArgoWireTypeStore(input);
    for (const [name, wireType] of store) {
        argoSchemas.set(name, wireType);
    }
    if (aliasMap) {
        const entries = aliasMap instanceof Map ? [...aliasMap.entries()] : Object.entries(aliasMap);
        for (const [storeName, targetKey] of entries) {
            const schema = store.get(storeName);
            if (schema && typeof targetKey === 'string' && targetKey.length) {
                argoSchemas.set(targetKey, schema);
            }
        }
    }
    return store;
};
export const parseArgoAdminCapabilities = (content, queryId, dataPath) => {
    const targetPath = dataPath || 'xwa2_newsletter_admin';
    return wrapArgoDecode(queryId, targetPath, () => {
        const header = parseArgoHeader(content);
        if (header.selfDescribing) {
            return decodeArgoMessage(content, undefined);
        }
        return decodeArgoMessage(content, makeAdminCapabilitiesSchema(targetPath));
    });
};
export const parseArgoNewsletterMetadata = (content, queryId, dataPath) => {
    const targetPath = dataPath || 'xwa2_newsletter';
    return wrapArgoDecode(queryId, targetPath, () => {
        const customSchema = getArgoSchema(queryId, targetPath);
        if (customSchema) {
            return decodeArgoMessage(content, customSchema);
        }
        const header = parseArgoHeader(content);
        if (header.selfDescribing) {
            return decodeArgoMessage(content, undefined);
        }
        const sliced = sliceArgoMessage(content);
        const candidates = header.inlineEverything ? [sliced.core] : sliced.blocks;
        for (const block of candidates) {
            const text = block.toString('latin1');
            const match = text.match(/120363\d{12}@newsletter/);
            if (match) {
                return { data: { [targetPath]: { id: match[0] } } };
            }
        }
        throw argoError(queryId, targetPath, 'newsletter id not found in Argo payload');
    });
};
export const parseArgoMexResult = (content, queryId, dataPath) => {
    return wrapArgoDecode(queryId, dataPath, () => {
        if (!Buffer.isBuffer(content) && !(content instanceof Uint8Array)) {
            throw argoError(queryId, dataPath, 'empty payload');
        }
        const customSchema = getArgoSchema(queryId, dataPath);
        if (customSchema) {
            return decodeArgoMessage(content, customSchema);
        }
        const header = parseArgoHeader(content);
        if (header.selfDescribing) {
            return decodeArgoMessage(content, undefined);
        }
        if (queryId === QueryIds.ADMIN_CAPABILITIES) {
            return parseArgoAdminCapabilities(content, queryId, dataPath);
        }
        if (queryId === QueryIds.METADATA) {
            return parseArgoNewsletterMetadata(content, queryId, dataPath);
        }
        throw argoError(queryId, dataPath, 'unsupported Argo schema for this query', { argoHeader: header });
    });
};
const parseMexResult = (content, queryId, dataPath, format) => {
    if (format === 'argo') {
        return parseArgoMexResult(content, queryId, dataPath);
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
export const parseMexNotificationPayload = (payloadNode, opName, fallbackFormat) => {
    const content = payloadNode?.content;
    if (content === undefined || content === null || Array.isArray(content)) {
        throw new Boom(`Invalid MEX notification payload (${opName || payloadNode?.tag || 'unknown'})`, {
            statusCode: 400,
            data: { opName }
        });
    }
    const format = payloadNode?.attrs?.format ?? fallbackFormat;
    if (format === 'argo') {
        const buf = Buffer.isBuffer(content) || content instanceof Uint8Array
            ? content
            : Buffer.from(String(content), 'binary');
        return parseArgoMexResult(buf, opName, opName);
    }
    const raw = Buffer.isBuffer(content)
        ? content.toString('utf-8')
        : (content instanceof Uint8Array
            ? Buffer.from(content.buffer, content.byteOffset, content.byteLength).toString('utf-8')
            : String(content));
    return JSON.parse(raw);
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

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';
import { proto } from '../../WAProto/index.js';
import { getNativeFlowEnvelope, getNativeFlowNode, unwrapMessageContent } from '../messages/interactive.js';

const indexCache = new WeakMap();
const SMALL_CHILDREN_THRESHOLD = 16;
const getNodeIndex = (node) => {
    let cached = indexCache.get(node);
    if (!cached || cached.content !== node.content || cached.length !== node.content.length) {
        const index = new Map();
        for (const child of node.content) {
            if (!child || typeof child !== 'object')
                continue;
            let arr = index.get(child.tag);
            if (!arr)
                index.set(child.tag, (arr = []));
            arr.push(child);
        }
        cached = { content: node.content, length: node.content.length, index };
        indexCache.set(node, cached);
    }
    return cached.index;
};
export const getBinaryNodeChildren = (node, childTag) => {
    if (!node || !Array.isArray(node.content))
        return [];
    if (node.content.length <= SMALL_CHILDREN_THRESHOLD) {
        const matched = [];
        for (const child of node.content) {
            if (child && typeof child === 'object' && child.tag === childTag) {
                matched.push(child);
            }
        }
        return matched;
    }
    const matched = getNodeIndex(node).get(childTag);
    return matched ? matched.slice() : [];
};
export const getBinaryNodeChild = (node, childTag) => {
    if (!node || !Array.isArray(node.content))
        return undefined;
    if (node.content.length <= SMALL_CHILDREN_THRESHOLD) {
        for (const child of node.content) {
            if (child && typeof child === 'object' && child.tag === childTag) {
                return child;
            }
        }
        return undefined;
    }
    return getNodeIndex(node).get(childTag)?.[0];
};
export const getAllBinaryNodeChildren = ({ content }) => {
    if (Array.isArray(content)) {
        return content;
    }
    return [];
};
export const getBinaryNodeChildBuffer = (node, childTag) => {
    const child = getBinaryNodeChild(node, childTag)?.content;
    if (Buffer.isBuffer(child) || child instanceof Uint8Array) {
        return child;
    }
};
export const getBinaryNodeChildString = (node, childTag) => {
    const child = getBinaryNodeChild(node, childTag)?.content;
    if (Buffer.isBuffer(child) || child instanceof Uint8Array) {
        return Buffer.from(child).toString('utf-8');
    }
    else if (typeof child === 'string') {
        return child;
    }
};
export const getBinaryNodeChildUInt = (node, childTag, length) => {
    const buff = getBinaryNodeChildBuffer(node, childTag);
    if (buff) {
        return bufferToUInt(buff, length);
    }
};
export const assertNodeErrorFree = (node) => {
    const errNode = getBinaryNodeChild(node, 'error');
    if (errNode) {
        throw new Boom(errNode.attrs.text || 'Unknown error', { data: +errNode.attrs.code });
    }
};
export const reduceBinaryNodeToDictionary = (node, tag) => {
    const nodes = getBinaryNodeChildren(node, tag);
    const dict = nodes.reduce((dict, { attrs }) => {
        if (typeof attrs.name === 'string') {
            dict[attrs.name] = attrs.value || attrs.config_value;
        }
        else {
            dict[attrs.config_code] = attrs.value || attrs.config_value;
        }
        return dict;
    }, {});
    return dict;
};
export const getBinaryNodeMessages = ({ content }) => {
    const msgs = [];
    if (Array.isArray(content)) {
        for (const item of content) {
            if (item.tag === 'message') {
                msgs.push(proto.WebMessageInfo.decode(item.content).toJSON());
            }
        }
    }
    return msgs;
};
function bufferToUInt(e, t) {
    let a = 0;
    for (let i = 0; i < t; i++) {
        a = 256 * a + e[i];
    }
    return a;
}
const tabs = (n) => '\t'.repeat(n);
export function binaryNodeToString(node, i = 0) {
    if (!node) {
        return node;
    }
    if (typeof node === 'string') {
        return tabs(i) + node;
    }
    if (node instanceof Uint8Array) {
        return tabs(i) + Buffer.from(node).toString('hex');
    }
    if (Array.isArray(node)) {
        return node.map(x => tabs(i + 1) + binaryNodeToString(x, i + 1)).join('\n');
    }
    const children = binaryNodeToString(node.content, i + 1);
    const tag = `<${node.tag} ${Object.entries(node.attrs || {})
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${k}='${v}'`)
        .join(' ')}`;
    const content = children ? `>\n${children}\n${tabs(i)}</${node.tag}>` : '/>';
    return tag + content;
}

const getListTypeContent = (message) => ({
    tag: 'list',
    attrs: {
        v: '2',
        type: message.listMessage.listType === proto.Message.ListMessage.ListType.PRODUCT_LIST ? 'product_list' : 'single_select'
    }
});
const NATIVE_FLOW_ATTRIBUTE = { type: 'native_flow', v: '1' };
const MIXED_NATIVE_FLOW = {
    tag: 'interactive',
    attrs: NATIVE_FLOW_ATTRIBUTE,
    content: [
        {
            tag: 'native_flow',
            attrs: { v: '9', name: 'mixed' }
        }
    ]
};
export const getBizBinaryNode = (message, options) => {
    const content = unwrapMessageContent(message) ?? {};
    const flowMsg = content.interactiveMessage?.nativeFlowMessage;
    if (flowMsg) {
        const envelope = getNativeFlowEnvelope(content, options);
        const interactiveNode = {
            tag: 'interactive',
            attrs: NATIVE_FLOW_ATTRIBUTE,
            content: [getNativeFlowNode(envelope)]
        };
        if (envelope.ctaCopy) {
            return {
                tag: 'biz',
                attrs: {},
                content: [interactiveNode]
            };
        }
        return {
            tag: 'biz',
            attrs: { native_flow_name: envelope.name },
            content: [interactiveNode]
        };
    }
    const carouselFlow = content.interactiveMessage?.carouselMessage?.cards?.some(card => card?.nativeFlowMessage);
    if (carouselFlow || content.buttonsMessage || content.templateMessage) {
        return {
            tag: 'biz',
            attrs: { native_flow_name: 'mixed' },
            content: [MIXED_NATIVE_FLOW]
        };
    }
    if (content.listMessage) {
        return {
            tag: 'biz',
            attrs: {},
            content: [getListTypeContent(content)]
        };
    }
    return {
        tag: 'biz',
        attrs: {},
        content: []
    };
};

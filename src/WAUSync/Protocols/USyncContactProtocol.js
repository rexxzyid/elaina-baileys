/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { getBinaryNodeChild } from '../../WABinary/index.js';
export class USyncContactProtocol {
    constructor(addressingMode) {
        this.name = 'contact';
        this.addressingMode = addressingMode;
    }
    getQueryElement() {
        return {
            tag: 'contact',
            attrs: this.addressingMode === 'lid' ? { addressing_mode: 'lid' } : {}
        };
    }
    getUserElement(user) {
        if (user.phone) {
            return {
                tag: 'contact',
                attrs: {},
                content: user.phone
            };
        }
        if (user.username) {
            return {
                tag: 'contact',
                attrs: {
                    username: user.username,
                    ...(user.usernameKey ? { pin: user.usernameKey } : {}),
                    ...(user.lid ? { lid: user.lid } : {})
                }
            };
        }
        if (user.type) {
            return {
                tag: 'contact',
                attrs: {
                    type: user.type
                }
            };
        }
        return null;
    }
    parser(node) {
        if (node.tag !== 'contact') {
            return null;
        }
        const errorNode = getBinaryNodeChild(node, 'error');
        if (errorNode) {
            return {
                errorCode: errorNode.attrs.code ?? null,
                errorText: errorNode.attrs.text ?? null
            };
        }
        const result = {
            type: node?.attrs?.type ?? null
        };
        if (typeof node?.attrs?.username === 'string') {
            result.username = node.attrs.username;
        }
        if (typeof node?.content === 'string') {
            result.content = node.content;
        }
        return result;
    }
}

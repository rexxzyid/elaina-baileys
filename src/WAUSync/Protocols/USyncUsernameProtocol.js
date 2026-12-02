/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { getBinaryNodeChild } from '../../WABinary/index.js';
export class USyncUsernameProtocol {
    constructor() {
        this.name = 'username';
    }
    getQueryElement() {
        return {
            tag: 'username',
            attrs: {}
        };
    }
    getUserElement(user) {
        if (typeof user?.username === 'string' && user.username.length > 0) {
            return {
                tag: 'username',
                attrs: {
                    username: user.username
                }
            };
        }
        return null;
    }
    parser(node) {
        if (node.tag !== 'username') {
            return null;
        }
        const errorNode = getBinaryNodeChild(node, 'error');
        if (errorNode) {
            return {
                errorCode: errorNode.attrs.code ?? null,
                errorText: errorNode.attrs.text ?? null
            };
        }
        return typeof node.content === 'string' ? node.content : null;
    }
}

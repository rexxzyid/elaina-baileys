/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
/** Binary node used internally by the WhatsApp protocol. */
export type BinaryNode = {
    tag: string;
    attrs: {
        [key: string]: string;
    };
    content?: BinaryNode[] | string | Uint8Array;
};
export type BinaryNodeAttributes = BinaryNode['attrs'];
export type BinaryNodeData = BinaryNode['content'];

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { NativeFlowNodeOptions } from '../messages/interactive.js';
export function binaryNodeToString(node: any, i?: number): any;
export function getBinaryNodeChildren(node: any, childTag: any): any;
export function getBinaryNodeChild(node: any, childTag: any): any;
export function getAllBinaryNodeChildren({ content }: {
    content: any;
}): any[];
export function getBinaryNodeChildBuffer(node: any, childTag: any): any;
export function getBinaryNodeChildString(node: any, childTag: any): any;
export function getBinaryNodeChildUInt(node: any, childTag: any, length: any): number | undefined;
export function assertNodeErrorFree(node: any): void;
export function reduceBinaryNodeToDictionary(node: any, tag: any): any;
export function getBinaryNodeMessages({ content }: {
    content: any;
}): {
    [k: string]: any;
}[];
export function getBizBinaryNode(message: any, options?: NativeFlowNodeOptions): {
    tag: string;
    attrs: {
        actual_actors: string;
        host_storage: string;
        privacy_mode_ts: string;
        native_flow_name?: string;
    };
    content: {
        tag: string;
        attrs: {
            type?: string;
            v: string;
            name?: string;
            well_version?: string;
            flow_message_version?: string;
        };
        content?: {
            tag: string;
            attrs: {
                v?: string;
                name?: string;
            };
            content?: {
                tag: string;
                attrs: Record<string, string>;
            }[];
        }[];
    }[];
};

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export interface UsyncContactResult {
    type?: string | null;
    username?: string;
    content?: string;
}
export interface UsyncContactError {
    errorCode: number | null;
    errorText: string | null;
}
export declare class USyncContactProtocol {
    name: string;
    addressingMode: string | undefined;
    constructor(addressingMode?: string);
    getQueryElement(): {
        tag: string;
        attrs: {
            addressing_mode?: string;
        };
    };
    getUserElement(user: any): {
        tag: string;
        attrs: Record<string, any>;
        content?: any;
    } | null;
    parser(node: any): UsyncContactResult | UsyncContactError | null;
}

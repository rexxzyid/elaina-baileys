/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export interface UsyncProtocolError {
    errorCode: number | null;
    errorText: string | null;
}
export declare class USyncUsernameProtocol {
    name: string;
    getQueryElement(): {
        tag: string;
        attrs: {};
    };
    getUserElement(user: {
        username?: string;
    }): {
        tag: string;
        attrs: {
            username: string;
        };
    } | null;
    parser(node: {
        tag: string;
        attrs: Record<string, string>;
        content?: unknown;
    }): string | UsyncProtocolError | null;
}

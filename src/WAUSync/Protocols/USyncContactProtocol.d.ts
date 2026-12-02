/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export class USyncContactProtocol {
    name: string;
    getQueryElement(): {
        tag: string;
        attrs: {};
    };
    getUserElement(user: any): {
        tag: string;
        attrs: {
            type?: undefined;
        };
        content: any;
    } | {
        tag: string;
        attrs: {
            lid?: any;
            pin?: any;
            username: any;
            type?: undefined;
        };
        content?: undefined;
    } | {
        tag: string;
        attrs: {
            type: any;
        };
        content?: undefined;
    } | {
        tag: string;
        attrs: {
            type?: undefined;
        };
        content?: undefined;
    };
    parser(node: any): {
        type?: string | null;
        username?: string;
        content?: string;
    } | {
        errorCode: number | null;
        errorText: string | null;
    } | null;
}

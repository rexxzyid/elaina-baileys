/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export class USyncQuery {
    protocols: any[];
    users: any[];
    context: string;
    mode: string;
    withMode(mode: any): this;
    withContext(context: any): this;
    withUser(user: any): this;
    parseUSyncQueryResult(result: any): {
        list: Array<Record<string, any>>;
        sideList: unknown[];
        error: Record<string, {
            errorCode: number | null;
            errorText: string | null;
            errorBackoff: number | null;
        }>;
        refresh: Record<string, number>;
    } | undefined;
    withDeviceProtocol(): this;
    withContactProtocol(addressingMode?: string): this;
    withStatusProtocol(): this;
    withDisappearingModeProtocol(): this;
    withBotProfileProtocol(): this;
    withLIDProtocol(): this;
    withUsernameProtocol(): this;
}

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export class PrimaryMessageStore {
    constructor(filePath?: string | null, options?: { maxPerChat?: number; maxTotal?: number; origin?: string });
    filePath: string | null;
    maxPerChat: number;
    maxTotal: number;
    chats: Map<string, { id: string; messages: any[] }>;
    total: number;
    origin: string;
    losses: any[];
    append(record: Record<string, any>): any;
    revoke(chatId: string, id: string): boolean;
    getMessages(chatId: string): any[];
    listChats(): Array<{ id: string; conversationTimestamp: number; messages: any[] }>;
    snapshot(pushNames?: any[]): { chats: any[]; records: Record<string, any[]>; pushNames: any[] };
    flush(): void;
}

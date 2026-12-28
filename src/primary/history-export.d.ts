/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const INLINE_MAX: number;
export const HISTORY_SYNC_NOTIFICATION: number;
export function buildHistorySnapshot(messageStore: any, pushNames?: any[]): Record<string, any>;
export function encodeHistorySyncBlob(snapshot: Record<string, any>, opts?: { syncType?: number; chunkOrder?: number; progress?: number }): Buffer;
export function buildHistoryExport(messageStore: any, options?: Record<string, any>): { blob: Buffer; inline: boolean; bytes: number; counts: { chats: number; messages: number } };
export function buildHistorySyncNotification(blob: Buffer, opts?: { requestId?: string }): { notification: any; message: any; blob: Buffer };

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const LINK_NOTIFICATION_TTL_MS: number;
export class PrimaryLinking {
    constructor(options: {
        sendIq: (node: any) => Promise<any>;
        emit?: (event: string, data: any) => void;
        identity: { public: Buffer | Uint8Array; private: Buffer | Uint8Array };
        ownPhone: string;
        ownLid?: string | null;
        journalPath?: string | null;
        timeoutMs?: number;
    });
    pendingInvitations(): Array<{ id: string; expiresAt: number; companion: string }>;
    handleNotification(node: any): boolean;
    approve(pairingCode: string, options?: { invitationId?: string; timeoutMs?: number }): Promise<Record<string, any>>;
    approveQr(qrInput: string, options?: Record<string, any>): Promise<Record<string, any>>;
    listLinkedDevices(): Array<Record<string, any>>;
    close(): void;
}
export function parseCompanionQr(input: string): { ref: Buffer; noise: Buffer; peer: Buffer; secret: Buffer; platformId: number | null };
export function primaryLinkingFailure(code: string, detail?: string): Error;

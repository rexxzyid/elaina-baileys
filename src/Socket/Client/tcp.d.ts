/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { AbstractSocketClient } from './types.js';
export class TcpClient extends AbstractSocketClient {
    constructor(url: string | URL, config: Record<string, any>);
    socket: import('net').Socket | null;
    connected: boolean;
    explicitClose: boolean;
    get isOpen(): boolean;
    get isClosed(): boolean;
    get isClosing(): boolean;
    get isConnecting(): boolean;
    connect(): void;
    close(): Promise<void>;
    send(data: Uint8Array | string, cb?: (error?: Error | null) => void): boolean;
}

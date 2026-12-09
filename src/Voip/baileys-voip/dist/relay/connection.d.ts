import type { RelayChannel, RelayEvents } from '../host.js';
export interface RelayDialerOptions {
    /** Time to open the channel in milliseconds. Defaults to 10 seconds. */
    timeoutMs?: number;
    /** Called every 5 seconds while a relay channel is open, with what it sent and shed since the last call. */
    onSendStats?: (stats: RelaySendStats) => void;
}
/** Outbound counters for one relay channel over one reporting interval. */
export interface RelaySendStats {
    sentPackets: number;
    sentBytes: number;
    /** Packets dropped because the backlog passed the hard limit. */
    shedAll: number;
    /** Largest backlog seen, in bytes. */
    maxBacklog: number;
}
export declare const RELAY_CHANNEL_LABEL = "pre-negotiated";
export declare const RELAY_CHANNEL_OPTIONS: {
    negotiated: boolean;
    id: number;
    maxRetransmits: number;
};
interface RelayConnection {
    readonly closed: boolean;
    open(send: RelayChannel['send'], bufferedAmount?: () => number): void;
    packet(packet: Uint8Array): void;
    fail(reason: string): void;
    close(): void;
}
export declare function openRelay(events: RelayEvents, { timeoutMs }: RelayDialerOptions, start: (connection: RelayConnection) => Promise<void>, cleanup: () => void): Promise<RelayChannel>;
export {};

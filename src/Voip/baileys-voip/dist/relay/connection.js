export const RELAY_CHANNEL_LABEL = 'pre-negotiated';
export const RELAY_CHANNEL_OPTIONS = { negotiated: true, id: 0, maxRetransmits: 0 };
export function openRelay(events, { timeoutMs = 10_000 }, start, cleanup) {
    return new Promise((resolve, reject) => {
        let closed = false;
        let opened = false;
        const finish = (reason) => {
            if (closed)
                return;
            closed = true;
            clearTimeout(timer);
            if (!opened)
                reject(new Error(reason ?? 'Relay channel closed before opening'));
            try {
                cleanup();
            }
            finally {
                events.onClose(reason);
            }
        };
        const timer = setTimeout(() => finish('Timed out opening the relay channel'), timeoutMs);
        const connection = {
            get closed() {
                return closed;
            },
            open(send, bufferedAmount) {
                if (closed || opened)
                    return;
                opened = true;
                clearTimeout(timer);
                resolve({
                    send(packet) {
                        if (!closed)
                            send(packet);
                    },
                    close: () => finish(),
                    bufferedAmount: () => (closed || !bufferedAmount ? 0 : bufferedAmount())
                });
            },
            packet(packet) {
                if (!closed)
                    events.onPacket(packet);
            },
            fail: finish,
            close: () => finish()
        };
        void start(connection).catch(() => finish('Could not negotiate the relay connection'));
    });
}

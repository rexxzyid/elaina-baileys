/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import net from 'net';
import { AbstractSocketClient } from './types.js';

const parseTarget = (url) => {
    if (url instanceof URL) {
        return { host: url.hostname || 'g.whatsapp.net', port: Number(url.port) || 443 };
    }
    const text = String(url || '');
    if (/^tcp:\/\//i.test(text)) {
        const parsed = new URL(text);
        return { host: parsed.hostname || 'g.whatsapp.net', port: Number(parsed.port) || 443 };
    }
    const match = /^([^:]+)(?::(\d+))?$/.exec(text);
    if (match) {
        return { host: match[1] || 'g.whatsapp.net', port: Number(match[2]) || 443 };
    }
    return { host: 'g.whatsapp.net', port: 443 };
};

export class TcpClient extends AbstractSocketClient {
    constructor(url, config) {
        super(url, config);
        this.socket = null;
        this.connected = false;
        this.explicitClose = false;
    }

    get isOpen() {
        return Boolean(this.connected && this.socket && !this.socket.destroyed);
    }

    get isClosed() {
        return this.socket === null || this.socket.destroyed;
    }

    get isClosing() {
        return Boolean(this.socket && !this.socket.destroyed && this.explicitClose);
    }

    get isConnecting() {
        return Boolean(this.socket && !this.connected && !this.socket.destroyed);
    }

    connect() {
        if (this.socket) {
            return;
        }
        const { host, port } = parseTarget(this.url);
        const socket = net.createConnection({ host, port });
        this.socket = socket;
        socket.setNoDelay?.(true);
        socket.setKeepAlive?.(true, 15000);
        socket.once('connect', () => {
            this.connected = true;
            this.emit('open');
        });
        socket.on('data', data => this.emit('message', data));
        socket.on('error', error => this.emit('error', error));
        socket.on('close', (hadError) => {
            this.connected = false;
            this.emit('close', hadError);
        });
        if (Number.isFinite(this.config?.connectTimeoutMs) && this.config.connectTimeoutMs > 0) {
            socket.setTimeout(this.config.connectTimeoutMs, () => {
                const error = new Error('TCP connect timeout');
                error.code = 'ETIMEDOUT';
                socket.destroy(error);
            });
        }
    }

    async close() {
        const socket = this.socket;
        if (!socket) {
            return;
        }
        this.explicitClose = true;
        this.connected = false;
        if (socket.destroyed) {
            this.socket = null;
            return;
        }
        await new Promise(resolve => {
            socket.once('close', resolve);
            socket.destroy();
            setTimeout(resolve, 1000).unref?.();
        });
        this.socket = null;
    }

    send(data, cb) {
        const socket = this.socket;
        if (!socket || socket.destroyed || !this.connected) {
            cb?.(new Error('TCP socket is not open'));
            return false;
        }
        try {
            socket.write(data, cb);
            return true;
        }
        catch (error) {
            cb?.(error);
            return false;
        }
    }
}

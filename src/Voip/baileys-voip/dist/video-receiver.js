import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
/** Requests for a keyframe from one sender closer together than this are coalesced. */
const KEYFRAME_REQUEST_INTERVAL_MS = 1000;
/** Unread video a subscriber may hold before frames are dropped (about a minute at 600 kbit/s). */
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;
/**
 * Video coming out of a call. `subscribe(jid)` (or its alias `video(jid)`) gives an Annex-B H.264
 * byte stream of one sender, ready to pipe into `createVideoFileWriter` or FFmpeg.
 *
 * Events: `frame(frame: ReceivedVideoFrame)` for every access unit received, with its metadata.
 */
export class VideoReceiver extends EventEmitter {
    options;
    streams = new Map();
    lastKeyframeRequest = new Map();
    closed = false;
    constructor(options = {}) {
        super();
        this.options = options;
    }
    /**
     * Annex-B video from `jid`, a user or device jid. The stream ends when the call ends; destroy it
     * to unsubscribe.
     */
    subscribe(jid, options = {}) {
        const stream = new Readable({ read() { } });
        if (this.closed) {
            stream.push(null);
            return stream;
        }
        const waitForKeyframe = options.waitForKeyframe ?? true;
        const entry = { stream, started: !waitForKeyframe };
        const set = this.streams.get(jid) ?? new Set();
        set.add(entry);
        this.streams.set(jid, set);
        stream.once('close', () => {
            set.delete(entry);
            if (!set.size && this.streams.get(jid) === set)
                this.streams.delete(jid);
        });
        if (waitForKeyframe)
            this.askForKeyframe(jid, true);
        return stream;
    }
    /** Alias of `subscribe`. */
    video(jid, options) {
        return this.subscribe(jid, options);
    }
    /** @internal One access unit from the engine. */
    frame(frame) {
        if (this.closed)
            return;
        this.emit('frame', frame);
        const keys = frame.device === frame.sender ? [frame.sender] : [frame.sender, frame.device];
        for (const jid of keys) {
            const subscribers = this.streams.get(jid);
            if (!subscribers)
                continue;
            for (const entry of subscribers) {
                if (!entry.started) {
                    if (!frame.keyframe) {
                        this.askForKeyframe(jid, false);
                        continue;
                    }
                    entry.started = true;
                }
                if (entry.stream.readableLength >= MAX_BUFFERED_BYTES) {
                    // A reader that stopped draining loses frames, then restarts on a keyframe so its
                    // decoder never sees the gap.
                    entry.started = false;
                    this.askForKeyframe(jid, false);
                    continue;
                }
                entry.stream.push(Buffer.from(frame.data));
            }
        }
    }
    /** @internal The call ended. */
    close() {
        this.closed = true;
        for (const set of this.streams.values()) {
            for (const entry of set)
                entry.stream.push(null);
        }
        this.streams.clear();
    }
    askForKeyframe(jid, force) {
        const now = performance.now();
        const last = this.lastKeyframeRequest.get(jid);
        if (!force && last !== undefined && now - last < KEYFRAME_REQUEST_INTERVAL_MS)
            return;
        this.lastKeyframeRequest.set(jid, now);
        this.options.requestKeyframe?.(jid);
    }
}

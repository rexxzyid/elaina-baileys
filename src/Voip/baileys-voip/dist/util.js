import { once } from 'node:events';
export async function entersState(target, status, timeoutOrSignal) {
    if (target.state.status === status)
        return target;
    if (typeof timeoutOrSignal !== 'number') {
        await once(target, status, { signal: timeoutOrSignal });
        return target;
    }
    // A referenced timer, unlike AbortSignal.timeout(), keeps Node alive until the wait settles.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')), timeoutOrSignal);
    try {
        await once(target, status, { signal: controller.signal });
    }
    finally {
        clearTimeout(timer);
    }
    return target;
}

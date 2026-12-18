const DEFAULT_ENDPOINT = 'https://helper.rexxhayanasi.cv/helper-elaina';
const DEFAULT_TIMEOUT_MS = 75000;
const MAX_PROMPT_LENGTH = 12000;
const MAX_CONTEXT_LENGTH = 4000;
export function attachHelperElaina(sock, config = {}) {
    if (!sock || typeof sock.sendMessage !== 'function') {
        throw new TypeError('sock.sendMessage wajib tersedia');
    }
    const helperConfig = config.helperElaina && typeof config.helperElaina === 'object' ? config.helperElaina : {};
    const endpoint = helperConfig.endpoint || config.helperElainaEndpoint || DEFAULT_ENDPOINT;
    const timeoutMs = Number(helperConfig.timeoutMs) > 0 ? Number(helperConfig.timeoutMs) : DEFAULT_TIMEOUT_MS;
    const fetchImpl = helperConfig.fetchImpl || globalThis.fetch;
    sock.helperElaina = async (jid, prompt, options = {}) => {
        if (typeof jid !== 'string' || !jid) {
            throw new TypeError('jid wajib berupa string');
        }
        if (typeof prompt !== 'string' || !prompt.trim()) {
            throw new TypeError('prompt wajib berupa string tidak kosong');
        }
        if (prompt.length > MAX_PROMPT_LENGTH) {
            throw new RangeError(`prompt maksimal ${MAX_PROMPT_LENGTH} karakter`);
        }
        if (typeof fetchImpl !== 'function') {
            throw new TypeError('fetch tidak tersedia di runtime ini');
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        let response;
        try {
            response = await fetchImpl(endpoint, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                    prompt: prompt.trim(),
                    baileysVersion: typeof options.baileysVersion === 'string' ? options.baileysVersion.slice(0, 64) : null,
                    context: typeof options.context === 'string' ? options.context.slice(0, MAX_CONTEXT_LENGTH) : null
                }),
                signal: controller.signal
            });
        }
        catch (error) {
            if (error?.name === 'AbortError') {
                throw new Error(`helperElaina timeout setelah ${timeoutMs} ms`);
            }
            throw new Error('helperElaina gagal menghubungi API');
        }
        finally {
            clearTimeout(timer);
        }
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.ok || typeof data.answer !== 'string' || !data.answer.trim()) {
            throw new Error(typeof data?.error === 'string' && data.error ? data.error : 'Helper Elaina belum bisa menjawab. Coba lagi sebentar.');
        }
        const answer = data.answer.trim();
        const refused = data.refused === true;
        if (options.send === false) {
            return { answer, refused, sent: null };
        }
        const sent = await sock.sendMessage(jid, { text: answer }, options.quoted ? { quoted: options.quoted } : {});
        return { answer, refused, sent };
    };
    return sock;
}

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachHelperElaina, dissectHelperPayload } from '../src/helper/elaina.js';

test('helperElaina menjawab dan mengirim reply teks', async () => {
    const sent = [];
    const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: 'sent-1' } }; } };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async (url, init) => {
        assert.equal(url, 'https://helper.rexxhayanasi.cv/helper-elaina');
        const body = JSON.parse(init.body);
        assert.equal(body.prompt, 'Tolong benerin button ini');
        return { ok: true, status: 200, json: async () => ({ ok: true, answer: 'Pakai interactiveMessage native flow.' }) };
    } } });
    const result = await sock.helperElaina('123@g.us', 'Tolong benerin button ini', { quoted: { key: { id: 'q1' } } });
    assert.equal(result.refused, false);
    assert.equal(sent[0].content.text, 'Pakai interactiveMessage native flow.');
    assert.equal(sent[0].options.quoted.key.id, 'q1');
});

test('helperElaina refused dengan send false tidak mengirim', async () => {
    const sock = { sendMessage: async () => { throw new Error('tidak boleh kirim'); } };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, refused: true, answer: 'Maaf, Helper hanya untuk elaina-baileys.' }) }) } });
    const result = await sock.helperElaina('123@g.us', 'buatkan puisi', { send: false });
    assert.equal(result.refused, true);
    assert.equal(result.sent, null);
});

test('helperElaina error generik dan prompt kosong ditolak', async () => {
    const sock = { sendMessage: async () => ({}) };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async () => ({ ok: false, status: 502, json: async () => ({ ok: false, error: 'Helper Elaina belum bisa menjawab. Coba lagi sebentar.' }) }) } });
    await assert.rejects(() => sock.helperElaina('123@g.us', 'button error'), /belum bisa menjawab/);
    await assert.rejects(() => sock.helperElaina('123@g.us', '   '), /prompt wajib/);
});

test('helperElaina menerima prompt code panjang untuk ditruncate server', async () => {
    const sock = { sendMessage: async () => ({}) };
    let sentPrompt = '';
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async (url, init) => { sentPrompt = JSON.parse(init.body).prompt; return { ok: true, status: 200, json: async () => ({ ok: true, answer: 'Audit ringkas.' }) }; } } });
    const prompt = `Audit elaina-baileys\n${'const value = 1;\n'.repeat(600)}`;
    const result = await sock.helperElaina('123@g.us', prompt, { send: false });
    assert.equal(result.answer, 'Audit ringkas.');
    assert.equal(sentPrompt.length, prompt.trim().length);
});

test('helperElaina membongkar payload quoted lengkap dan reply document', async () => {
    const sent = [];
    let requestBody;
    const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: 'sent-2' } }; } };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async (url, init) => { requestBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ ok: true, answer: 'Payload interactive valid.' }) }; } } });
    const quoted = { key: { id: 'ABC', remoteJid: '6281234567890@s.whatsapp.net', participant: '6281234567890@s.whatsapp.net' }, message: { ephemeralMessage: { message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'halo 6281234567890', mimetype: 'image/jpeg', mediaKey: Buffer.from('secret'), url: 'https://mmg.whatsapp.net/path?token=abc', contextInfo: { quotedMessage: { conversation: 'anak pesan' }, mentionedJid: ['6281234567890@s.whatsapp.net'] } } } } } } } };
    const result = await sock.helperElaina('123@g.us', 'Audit payload ini', { quoted, includePayload: true, replyAs: 'document' });
    assert.equal(requestBody.payload.rootType, 'imageMessage');
    assert.deepEqual(requestBody.payload.wrappers, ['ephemeralMessage']);
    assert.ok(requestBody.payload.types.includes('viewOnceMessageV2'));
    assert.ok(requestBody.payload.types.includes('quotedMessage') || JSON.stringify(requestBody.payload).includes('anak pesan'));
    assert.doesNotMatch(JSON.stringify(requestBody.payload), /6281234567890|secret|token=abc|mmg\.whatsapp/);
    assert.equal(result.payload.sanitized, true);
    assert.equal(sent[0].content.fileName, 'helper-elaina.txt');
    assert.equal(sent[0].content.document.toString(), 'Payload interactive valid.');
    assert.equal(sent[0].options.quoted, quoted);
});

test('helperElaina timeout juga membatasi pembacaan body', async () => {
    const sock = { sendMessage: async () => ({}) };
    attachHelperElaina(sock, { helperElaina: {
        timeoutMs: 40,
        fetchImpl: async (url, init) => ({
            ok: true,
            json: () => new Promise((resolve, reject) => {
                const timer = setTimeout(() => resolve({ ok: true, answer: 'telat' }), 200);
                init.signal.addEventListener('abort', () => {
                    clearTimeout(timer);
                    const error = new Error('aborted');
                    error.name = 'AbortError';
                    reject(error);
                });
            })
        })
    } });
    await assert.rejects(
        () => sock.helperElaina('123@g.us', 'hi', { send: false }),
        /timeout setelah 40 ms/
    );
});

test('helperElaina timeout tidak valid jatuh ke default', async () => {
    const sock = { sendMessage: async () => ({}) };
    attachHelperElaina(sock, { helperElaina: {
        timeoutMs: Infinity,
        fetchImpl: async (url, init) => new Promise((resolve, reject) => {
            const timer = setTimeout(() => resolve({ ok: true, json: async () => ({ ok: true, answer: 'aman' }) }), 30);
            init.signal.addEventListener('abort', () => {
                clearTimeout(timer);
                const error = new Error('aborted');
                error.name = 'AbortError';
                reject(error);
            });
        })
    } });
    const result = await sock.helperElaina('123@g.us', 'hi', { send: false });
    assert.equal(result.answer, 'aman');
});

test('helperElaina membatasi payload lebar dan meredaksi nomor 8-9 digit', async () => {
    const sock = { sendMessage: async () => ({}) };
    let requestBody;
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async (url, init) => {
        requestBody = JSON.parse(init.body);
        return { ok: true, json: async () => ({ ok: true, answer: 'ok' }) };
    } } });
    const wide = { conversation: 'nomor 81234567 dan 812345678' };
    for (let index = 0; index < 5000; index++) {
        wide[`key${index}`] = { text: 'hello' };
    }
    const result = await sock.helperElaina('123@g.us', 'cek', { payload: wide, send: false });
    assert.equal(result.payload.truncated, true);
    assert.ok(result.payload.nodeCount <= 701);
    assert.ok(Object.keys(result.payload.tree).length <= 700);
    assert.ok(result.payload.rootKeys.length <= 100);
    assert.ok(JSON.stringify(requestBody).length < 50000);
    assert.match(result.payload.text.join(' '), /\[nomor\] dan \[nomor\]/);
    assert.doesNotMatch(JSON.stringify(requestBody), /81234567|812345678/);
});

test('helperElaina replyContent mendukung tipe pesan lain', async () => {
    const sent = [];
    const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return {}; } };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, answer: 'Jawaban' }) }) } });
    await sock.helperElaina('123@g.us', 'Audit button', { quoted: { message: { conversation: 'halo' } }, replyContent: (answer) => ({ image: { url: 'https://example.com/a.jpg' }, caption: answer }) });
    assert.equal(sent[0].content.caption, 'Jawaban');
});

test('helperElaina tidak mengirim payload quoted tanpa opt-in', async () => {
    const sock = { sendMessage: async () => ({}) };
    let requestBody;
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async (url, init) => {
        requestBody = JSON.parse(init.body);
        return { ok: true, json: async () => ({ ok: true, answer: 'ok' }) };
    } } });
    const quoted = { message: { conversation: 'rahasia 6281234567890' } };
    const result = await sock.helperElaina('123@g.us', 'cek', { quoted, send: false });
    assert.equal(requestBody.payload, null);
    assert.equal(result.payload, null);
    const explicit = await sock.helperElaina('123@g.us', 'cek', { quoted, includePayload: true, send: false });
    assert.equal(requestBody.payload.kind, 'whatsapp-payload');
    assert.equal(explicit.payload.sanitized, true);
    assert.match(JSON.stringify(requestBody.payload.text), /\[nomor\]/);
});

test('helperElaina collectText aman dari kunci sensitif, siklus, dan referensi ganda', () => {
    const shared = { text: 'satu 6281234567890' };
    const input = {
        conversation: 'halo',
        secret: { text: 'bocor' },
        mediaKey: { caption: 'bocor2' },
        a: shared,
        b: shared
    };
    input.self = input;
    const payload = dissectHelperPayload(input);
    assert.deepEqual(payload.text, ['halo', 'satu [nomor]']);
    assert.doesNotMatch(JSON.stringify(payload), /bocor/);
    assert.equal(payload.tree.self, '[circular]');
    assert.equal(payload.tree.secret, '[redacted]');
    assert.equal(payload.tree.mediaKey, '[redacted]');
});

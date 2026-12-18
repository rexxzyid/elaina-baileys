import assert from 'node:assert/strict';
import { test } from 'node:test';
import { attachHelperElaina } from '../src/helper/elaina.js';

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

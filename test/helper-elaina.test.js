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

test('helperElaina membongkar payload quoted lengkap dan reply document', async () => {
    const sent = [];
    let requestBody;
    const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return { key: { id: 'sent-2' } }; } };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async (url, init) => { requestBody = JSON.parse(init.body); return { ok: true, status: 200, json: async () => ({ ok: true, answer: 'Payload interactive valid.' }) }; } } });
    const quoted = { key: { id: 'ABC', remoteJid: '6281234567890@s.whatsapp.net', participant: '6281234567890@s.whatsapp.net' }, message: { ephemeralMessage: { message: { viewOnceMessageV2: { message: { imageMessage: { caption: 'halo 6281234567890', mimetype: 'image/jpeg', mediaKey: Buffer.from('secret'), url: 'https://mmg.whatsapp.net/path?token=abc', contextInfo: { quotedMessage: { conversation: 'anak pesan' }, mentionedJid: ['6281234567890@s.whatsapp.net'] } } } } } } } };
    const result = await sock.helperElaina('123@g.us', 'Audit payload ini', { quoted, replyAs: 'document' });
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

test('helperElaina replyContent mendukung tipe pesan lain', async () => {
    const sent = [];
    const sock = { sendMessage: async (jid, content, options) => { sent.push({ jid, content, options }); return {}; } };
    attachHelperElaina(sock, { helperElaina: { fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, answer: 'Jawaban' }) }) } });
    await sock.helperElaina('123@g.us', 'Audit button', { quoted: { message: { conversation: 'halo' } }, replyContent: (answer) => ({ image: { url: 'https://example.com/a.jpg' }, caption: answer }) });
    assert.equal(sent[0].content.caption, 'Jawaban');
});

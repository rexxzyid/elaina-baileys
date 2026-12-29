/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateWAMessageContent, shouldIncludeBizBinaryNode } from '../src/messages/build.js';
import { getBizNodeForMessage, getInteractiveResponse, patchInteractiveMessageForDevice } from '../src/messages/interactive.js';
import { getBizBinaryNode } from '../src/WABinary/generic-utils.js';
import { ctaAppLinkButton, nativeFlowButton, otpButton, psiNuxOptInButton } from '../src/messages/native-flow.js';
import { Button } from '../src/MessageBuilder/index.js';

const build = (content, options = {}) => generateWAMessageContent(content, options);

const params = button => JSON.parse(button.buttonParamsJson);

test('native flow button helpers for the new Android flows', async () => {
    const appLink = ctaAppLinkButton({
        displayText: 'Open app',
        url: 'https://example.com/app',
        androidAppMetadata: { package_name: 'com.example.app' },
        consentedUsersUrl: 'https://example.com/consent'
    });
    assert.equal(appLink.name, 'cta_app_link');
    assert.deepEqual(JSON.parse(appLink.buttonParamsJson), {
        display_text: 'Open app',
        url: 'https://example.com/app',
        android_app_metadata: { package_name: 'com.example.app' },
        consented_users_url: 'https://example.com/consent'
    });
    assert.equal(otpButton({ text: 'Copy OTP', otp: '123456', ctaDisplayName: 'OTP' }).name, 'otp');
    assert.deepEqual(JSON.parse(otpButton({ text: 'Copy OTP', otp: '123456', ctaDisplayName: 'OTP' }).buttonParamsJson), {
        display_text: 'Copy OTP',
        otp: '123456',
        cta_display_name: 'OTP'
    });
    assert.deepEqual(JSON.parse(psiNuxOptInButton({ text: 'Setuju', psiTargetMessageRowId: 'row-1' }).buttonParamsJson), {
        display_text: 'Setuju',
        psi_target_message_row_id: 'row-1'
    });
    assert.equal(nativeFlowButton('cta_reminder', { text: 'Ingatkan', id: 'r1' }).name, 'cta_reminder');
    assert.throws(() => nativeFlowButton('not_a_flow'), TypeError);
    assert.throws(() => nativeFlowButton('cta_app_link', []), TypeError);

    const content = await build({
        interactive: {
            body: 'Pilih',
            nativeFlow: {
                buttons: [
                    appLink,
                    { type: 'cta_pix_code_copy', text: 'Copy PIX', copyCode: '123' }
                ]
            }
        }
    });
    const buttons = content.interactiveMessage.nativeFlowMessage.buttons;
    assert.deepEqual(buttons.map(button => button.name), ['cta_app_link', 'cta_pix_code_copy']);
    assert.deepEqual(params(buttons[0]), JSON.parse(appLink.buttonParamsJson));
    assert.deepEqual(params(buttons[1]), { display_text: 'Copy PIX', copy_code: '123' });

    const card = await new Button({}).setBody('x').addButton(appLink).toCard();
    assert.equal(card.nativeFlowMessage.buttons[0].name, 'cta_app_link');
    assert.equal(card.nativeFlowMessage.buttons[0].buttonParamsJson, appLink.buttonParamsJson);
});

test('interactive native flow quick replies build like the documented shape', async () => {
    const content = await build({
        interactive: {
            header: { title: 'Sizes' },
            body: 'Pick a size',
            footer: 'Shop',
            nativeFlow: {
                buttons: [
                    { type: 'quick_reply', id: 'size_s', text: 'Small' },
                    { type: 'quick_reply', id: 'size_l', text: 'Large' }
                ]
            }
        }
    });
    const im = content.interactiveMessage;
    assert.equal(im.header.title, 'Sizes');
    assert.equal(im.header.hasMediaAttachment, false);
    assert.equal(im.body.text, 'Pick a size');
    assert.equal(im.footer.text, 'Shop');
    assert.equal(im.nativeFlowMessage.messageVersion, 1);
    assert.deepEqual(im.nativeFlowMessage.buttons.map(b => b.name), ['quick_reply', 'quick_reply']);
    assert.deepEqual(params(im.nativeFlowMessage.buttons[0]), { display_text: 'Small', id: 'size_s' });
    assert.equal(shouldIncludeBizBinaryNode(content), true);
    assert.equal(getBizBinaryNode(content).tag, 'biz');
});

test('interactive cta buttons map phone numbers and copy codes', async () => {
    const content = await build({
        interactive: {
            body: 'Your order has shipped',
            nativeFlow: {
                buttons: [
                    { type: 'cta_url', text: 'Track', url: 'https://example.com/track/123' },
                    { type: 'cta_call', text: 'Call us', phoneNumber: '+15550100' },
                    { type: 'cta_copy', text: 'Copy code', code: 'SAVE10' }
                ]
            }
        }
    });
    const buttons = content.interactiveMessage.nativeFlowMessage.buttons;
    assert.deepEqual(buttons.map(b => b.name), ['cta_url', 'cta_call', 'cta_copy']);
    assert.equal(params(buttons[0]).url, 'https://example.com/track/123');
    assert.equal(params(buttons[1]).phone_number, '+15550100');
    assert.equal(params(buttons[2]).copy_code, 'SAVE10');
    assert.equal(content.interactiveMessage.header, undefined);
});

test('interactive biz nodes use compat mixed envelope', async () => {
    const copy = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }] }
        }
    });
    assert.deepEqual(getBizNodeForMessage(copy).content[0].content[0].attrs, { v: '9', name: 'mixed' });
    assert.equal(getBizBinaryNode(copy).content.find(node => node.tag === 'interactive').content[0].attrs.name, 'mixed');

    const mixed = await build({
        interactive: {
            body: 'Campuran',
            nativeFlow: {
                buttons: [
                    { type: 'cta_url', text: 'Open', url: 'https://example.com' },
                    { type: 'quick_reply', id: 'x', text: 'X' }
                ]
            }
        }
    });
    assert.deepEqual(getBizNodeForMessage(mixed).content[0].content[0].attrs, { v: '9', name: 'mixed' });
    assert.equal(getBizBinaryNode(mixed).content.find(node => node.tag === 'interactive').content[0].attrs.name, 'mixed');

    const mapped = await build({
        interactive: {
            body: 'Bayar',
            nativeFlow: { buttons: [{ name: 'review_and_pay' }] }
        }
    });
    assert.equal(getBizNodeForMessage(mapped).content[0].content[0].attrs.name, 'mixed');

    const unknown = await build({
        interactive: {
            body: 'Pilih',
            nativeFlow: {
                buttons: [{
                    type: 'single_select',
                    title: 'Menu',
                    sections: [{ title: 'A', rows: [{ id: 'a', title: 'A' }] }]
                }]
            }
        }
    });
    assert.deepEqual(getBizNodeForMessage(unknown).content[0].content[0].attrs, { v: '9', name: 'mixed' });

    const quickReply = await build({
        interactive: {
            body: 'Pilih',
            nativeFlow: { buttons: [{ type: 'quick_reply', id: 'yes', text: 'Yes' }] }
        }
    });
    assert.deepEqual(getBizNodeForMessage(quickReply).content[0].content[0].attrs, { v: '9', name: 'mixed' });
    assert.deepEqual(getBizBinaryNode(quickReply).content.find(node => node.tag === 'interactive').content[0].attrs, { v: '9', name: 'mixed' });
});

test('interactive native flow biz node memakai versi sesuai flow dan membuka wrapper', async () => {
    const copy = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }] }
        }
    });
    const copyAttrs = getBizBinaryNode(copy).content.find(node => node.tag === 'interactive').content[0].attrs;
    assert.deepEqual(copyAttrs, { v: '9', name: 'mixed' });
    const copyInteractive = getBizBinaryNode(copy).content.find(node => node.tag === 'interactive');
    assert.deepEqual(copyInteractive.attrs, { type: 'native_flow', v: '1' });
    assert.equal(getBizBinaryNode(copy).content.some(node => node.tag === 'quality_control'), false);
    assert.equal(getBizBinaryNode(copy).attrs.native_flow_name, undefined);
    const mapped = await build({
        interactive: {
            body: 'Bayar',
            nativeFlow: { buttons: [{ name: 'review_and_pay' }] }
        }
    });
    const mappedAttrs = getBizBinaryNode(mapped).content.find(node => node.tag === 'interactive').content[0].attrs;
    assert.deepEqual(mappedAttrs, { v: '9', name: 'mixed' });
    const quickReply = await build({
        interactive: {
            body: 'Pilih',
            nativeFlow: { buttons: [{ type: 'quick_reply', id: 'yes', text: 'Yes' }] }
        }
    });
    assert.deepEqual(
        getBizBinaryNode(quickReply).content.find(node => node.tag === 'interactive').content[0].attrs,
        { v: '9', name: 'mixed' }
    );
    const legacyLocation = getBizBinaryNode({
        interactiveMessage: { nativeFlowMessage: { buttons: [{ name: 'send_location' }] } }
    });
    assert.deepEqual(
        legacyLocation.content.find(node => node.tag === 'interactive').content[0].attrs,
        { v: '9', name: 'mixed' }
    );
    const wrapped = { viewOnceMessage: { message: copy } };
    assert.equal(shouldIncludeBizBinaryNode(wrapped), true);
    assert.deepEqual(getBizNodeForMessage(wrapped).content[0].content[0].attrs, { v: '9', name: 'mixed' });
    assert.deepEqual(
        getBizBinaryNode(wrapped).content.find(node => node.tag === 'interactive').content[0].attrs,
        { v: '9', name: 'mixed' }
    );
});

test('biz node cta_copy memakai envelope compat mixed', async () => {
    const copy = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }] }
        }
    });
    const bizAttrs = getBizBinaryNode(copy).attrs;
    assert.deepEqual(bizAttrs, {});
    assert.deepEqual(getBizNodeForMessage(copy).attrs, {});
    const messageVersion = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }], messageVersion: 3 }
        }
    });
    assert.deepEqual(
        getBizBinaryNode(messageVersion).content.find(node => node.tag === 'interactive').content[0].attrs,
        { v: '9', name: 'mixed' }
    );
    assert.deepEqual(
        getBizBinaryNode(messageVersion, { nativeFlowName: 'mixed' }).content.find(node => node.tag === 'interactive').content[0].attrs,
        { name: 'mixed', v: '9' }
    );
    const mixed = await build({
        interactive: {
            body: 'Pilih',
            nativeFlow: {
                buttons: [
                    { type: 'cta_url', text: 'Open', url: 'https://example.com' },
                    { type: 'quick_reply', id: 'yes', text: 'Yes' }
                ]
            }
        }
    });
    assert.deepEqual(getBizBinaryNode(mixed).attrs, {});
    const template = getBizBinaryNode({ templateMessage: { hydratedTemplate: {} } });
    assert.deepEqual(template.attrs, {});
});

test('biz node memakai envelope compat mixed, nama flow hanya bila override', async () => {
    const url = await build({
        interactive: {
            body: 'Buka',
            nativeFlow: { buttons: [{ type: 'cta_url', text: 'Open', url: 'https://example.com' }] }
        }
    });
    assert.deepEqual(
        getBizBinaryNode(url).content.find(node => node.tag === 'interactive').content[0].attrs,
        { v: '9', name: 'mixed' }
    );
    assert.equal(getBizNodeForMessage(url).content[0].content[0].attrs.name, 'mixed');
    const forced = getBizBinaryNode(url, { nativeFlowName: 'mixed' });
    assert.deepEqual(forced.content.find(node => node.tag === 'interactive').content[0].attrs, { name: 'mixed', v: '9' });
});

test('native_flow membawa well_version dan flow_message_version hanya bila params menyediakannya', async () => {
    const plain = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }] }
        }
    });
    const plainNode = getBizBinaryNode(plain).content.find(node => node.tag === 'interactive').content[0];
    assert.deepEqual(plainNode, { tag: 'native_flow', attrs: { v: '9', name: 'mixed' } });

    const withParams = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: {
                buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }],
                messageParamsJson: JSON.stringify({
                    well_version: '7',
                    flow_message_version: '3',
                    flow_token: 'abc'
                })
            }
        }
    });
    const flowNode = getBizBinaryNode(withParams).content.find(node => node.tag === 'interactive').content[0];
    assert.deepEqual(flowNode, {
        tag: 'native_flow',
        attrs: { v: '9', name: 'mixed', well_version: '7', flow_message_version: '3' },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    });
    assert.deepEqual(
        getBizNodeForMessage(withParams).content[0].content[0],
        flowNode
    );

    const malformed = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: {
                buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }],
                messageParamsJson: 'not-json'
            }
        }
    });
    assert.deepEqual(
        getBizBinaryNode(malformed).content.find(node => node.tag === 'interactive').content[0].attrs,
        { v: '9', name: 'mixed' }
    );
});

test('native_flow membuang well_version non digit dan mencatat peringatan', async () => {
    const warnings = [];
    const logger = { warn: (context, message) => warnings.push({ context, message }) };
    const content = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: {
                buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }],
                messageParamsJson: JSON.stringify({ well_version: 'abc', flow_message_version: '3o' })
            }
        }
    });
    const node = getBizBinaryNode(content, { logger }).content.find(item => item.tag === 'interactive').content[0];
    assert.deepEqual(node, { tag: 'native_flow', attrs: { v: '9', name: 'mixed' } });
    assert.equal(warnings.length, 2);
    assert.deepEqual(warnings.map(item => item.context.key), ['well_version', 'flow_message_version']);
    assert.deepEqual(warnings.map(item => item.context.value), ['abc', '3o']);
});

test('native_flow memakai flow_message_version numerik sebagai v', async () => {
    const content = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: {
                buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }],
                messageParamsJson: JSON.stringify({ flow_message_version: '4', well_version: '6' })
            }
        }
    });
    const node = getBizNodeForMessage(content).content[0].content[0];
    assert.deepEqual(node, {
        tag: 'native_flow',
        attrs: { v: '9', name: 'mixed', well_version: '6', flow_message_version: '4' },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    });
});

test('native_flow menerima metadata eksplisit yang menimpa params', async () => {
    const content = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: {
                buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }],
                messageParamsJson: JSON.stringify({ well_version: '7', flow_message_version: '3' })
            }
        }
    });
    const node = getBizBinaryNode(content, { nativeFlowMetadata: { well_version: '9', flow_message_version: 4 } })
        .content.find(item => item.tag === 'interactive').content[0];
    assert.deepEqual(node, {
        tag: 'native_flow',
        attrs: { v: '9', name: 'mixed', well_version: '9', flow_message_version: '4' },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    });

    const withoutParams = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }] }
        }
    });
    const filled = getBizNodeForMessage(withoutParams, { nativeFlowMetadata: { well_version: '5' } }).content[0].content[0];
    assert.deepEqual(filled, {
        tag: 'native_flow',
        attrs: { v: '9', name: 'mixed', well_version: '5' },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    });
});

test('native_flow membuang metadata eksplisit non digit dan kembali ke params', async () => {
    const warnings = [];
    const logger = { warn: (context, message) => warnings.push({ context, message }) };
    const content = await build({
        interactive: {
            body: 'Kode kamu',
            nativeFlow: {
                buttons: [{ type: 'cta_copy', text: 'Copy', code: 'SAVE10' }],
                messageParamsJson: JSON.stringify({ well_version: '8', flow_message_version: '2' })
            }
        }
    });
    const node = getBizBinaryNode(content, {
        nativeFlowMetadata: { well_version: 'x1', flow_message_version: '2' },
        logger
    }).content.find(item => item.tag === 'interactive').content[0];
    assert.deepEqual(node, {
        tag: 'native_flow',
        attrs: { v: '9', name: 'mixed', well_version: '8', flow_message_version: '2' },
        content: [{ tag: 'extensions_metadata', attrs: {} }]
    });
    assert.equal(warnings.length, 1);
    assert.deepEqual(warnings[0].context, { key: 'well_version', value: 'x1' });
});

test('interactive single_select keeps sections and rejects empty ones', async () => {
    const content = await build({
        interactive: {
            body: 'What would you like?',
            nativeFlow: {
                buttons: [{
                    type: 'single_select',
                    title: 'Open menu',
                    sections: [{ title: 'Drinks', rows: [{ id: 'tea', title: 'Tea', description: 'Black tea' }] }]
                }]
            }
        }
    });
    const [button] = content.interactiveMessage.nativeFlowMessage.buttons;
    assert.equal(button.name, 'single_select');
    assert.deepEqual(params(button), {
        title: 'Open menu',
        sections: [{ title: 'Drinks', rows: [{ header: '', title: 'Tea', description: 'Black tea', id: 'tea' }] }]
    });
    await assert.rejects(
        build({ interactive: { body: 'x', nativeFlow: { buttons: [{ type: 'single_select', title: 'x', sections: [{ title: 'x', rows: [] }] }] } } }),
        /at least one row/
    );
});

test('interactive passes unknown flows through with params or buttonParamsJson', async () => {
    const content = await build({
        interactive: {
            body: 'Pay',
            nativeFlow: { buttons: [{ name: 'review_and_pay', params: { total: 1000 } }] }
        }
    });
    const [button] = content.interactiveMessage.nativeFlowMessage.buttons;
    assert.equal(button.name, 'review_and_pay');
    assert.deepEqual(params(button), { total: 1000 });

    const raw = await build({
        interactive: {
            body: 'Pay',
            nativeFlow: { buttons: [{ name: 'review_and_pay', buttonParamsJson: '{"total":2000}' }] }
        }
    });
    assert.deepEqual(params(raw.interactiveMessage.nativeFlowMessage.buttons[0]), { total: 2000 });
});

test('interactive requires exactly one of nativeFlow and carousel', async () => {
    await assert.rejects(build({ interactive: { body: 'x' } }), /exactly one/);
    await assert.rejects(
        build({ interactive: { body: 'x', nativeFlow: { buttons: [] }, carousel: { cards: [] } } }),
        /exactly one/
    );
});

test('interactive carousel builds cards with their own buttons', async () => {
    const prepareMedia = async media => media.video
        ? { videoMessage: { url: 'video', mimetype: 'video/mp4' } }
        : { imageMessage: { url: 'image', mimetype: 'image/jpeg' } };
    const { buildInteractiveMessage } = await import('../src/messages/interactive.js');
    const im = await buildInteractiveMessage({
        body: 'Our picks',
        carousel: {
            cards: [
                {
                    header: { image: { url: './a.jpg' } },
                    body: 'Blue mug',
                    buttons: [{ type: 'quick_reply', id: 'mug_blue', text: 'I want this' }]
                },
                {
                    header: { video: { url: './b.mp4' } },
                    body: 'Red mug',
                    buttons: [{ type: 'cta_url', text: 'Details', url: 'https://example.com/red' }]
                }
            ]
        }
    }, prepareMedia);
    assert.equal(im.carouselMessage.messageVersion, 1);
    assert.equal(im.carouselMessage.cards.length, 2);
    assert.equal(im.carouselMessage.cards[0].header.imageMessage.url, 'image');
    assert.equal(im.carouselMessage.cards[0].body.text, 'Blue mug');
    assert.equal(im.carouselMessage.cards[0].nativeFlowMessage.buttons[0].name, 'quick_reply');
    assert.equal(im.carouselMessage.cards[1].nativeFlowMessage.buttons[0].name, 'cta_url');
    assert.equal(getBizNodeForMessage({ interactiveMessage: im }).tag, 'biz');
});

test('interactive carousel requires media headers', async () => {
    const { buildInteractiveMessage } = await import('../src/messages/interactive.js');
    await assert.rejects(
        buildInteractiveMessage({
            body: 'x',
            carousel: { cards: [{ header: { title: 'no media' }, body: 'x', buttons: [] }] }
        }, async () => ({})),
        /image or video header/
    );
});

test('list message builds a single select list', async () => {
    const content = await build({
        list: {
            title: 'Menu',
            body: 'Choose a drink',
            footer: 'Cafe',
            buttonText: 'Open menu',
            sections: [{ title: 'Hot', rows: [{ id: 'tea', title: 'Tea', description: 'Black tea' }, { id: 'coffee', title: 'Coffee' }] }]
        }
    });
    const lm = content.listMessage;
    assert.equal(lm.title, 'Menu');
    assert.equal(lm.description, 'Choose a drink');
    assert.equal(lm.footerText, 'Cafe');
    assert.equal(lm.buttonText, 'Open menu');
    assert.equal(lm.listType, 1);
    assert.deepEqual(lm.sections[0].rows.map(r => r.rowId), ['tea', 'coffee']);
    assert.equal(shouldIncludeBizBinaryNode(content), true);
    assert.equal(getBizNodeForMessage(content).content[0].tag, 'list');
    await assert.rejects(build({ list: { sections: [{ title: 'x', rows: [] }] } }), /at least one row/);
});

test('reply buttons build an interactive native flow message with a header', async () => {
    const content = await build({
        replyButtons: {
            header: { title: 'Confirm' },
            body: 'Continue with the order?',
            footer: 'Shop',
            buttons: [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }]
        }
    });
    const im = content.interactiveMessage;
    assert.equal(im.header.title, 'Confirm');
    assert.equal(im.body.text, 'Continue with the order?');
    assert.equal(im.footer.text, 'Shop');
    assert.deepEqual(im.nativeFlowMessage.buttons.map(b => b.name), ['quick_reply', 'quick_reply']);
    assert.deepEqual(params(im.nativeFlowMessage.buttons[0]), { display_text: 'Yes', id: 'yes' });
    assert.equal(shouldIncludeBizBinaryNode(content), true);
    await assert.rejects(build({ replyButtons: { body: 'x', buttons: [] } }), /must not be empty/);
    await assert.rejects(build({ buttonsMessage: { contentText: 'x', buttons: [] } }), /no longer sent/);
});

test('template message builds hydrated buttons', async () => {
    const content = await build({
        template: {
            body: 'Your appointment is tomorrow',
            buttons: [
                { type: 'quick_reply', id: 'confirm', text: 'Confirm' },
                { type: 'url', text: 'Reschedule', url: 'https://example.com' },
                { type: 'call', text: 'Call', phoneNumber: '+15550100' }
            ]
        }
    });
    const tm = content.templateMessage;
    assert.equal(tm.hydratedTemplate.hydratedContentText, 'Your appointment is tomorrow');
    assert.equal(tm.hydratedTemplate.hydratedButtons[0].quickReplyButton.id, 'confirm');
    assert.equal(tm.hydratedTemplate.hydratedButtons[1].urlButton.url, 'https://example.com');
    assert.equal(tm.hydratedTemplate.hydratedButtons[2].callButton.phoneNumber, '+15550100');
    assert.equal(shouldIncludeBizBinaryNode(content), true);
});

test('native flow response builds an interactive response message', async () => {
    const content = await build({
        nativeFlowResponse: { name: 'galaxy_message', params: { flow_token: 'abc' }, body: 'Sent' }
    });
    const rm = content.interactiveResponseMessage;
    assert.equal(rm.body.text, 'Sent');
    assert.equal(rm.nativeFlowResponseMessage.name, 'galaxy_message');
    assert.equal(rm.nativeFlowResponseMessage.version, 1);
    assert.deepEqual(JSON.parse(rm.nativeFlowResponseMessage.paramsJson), { flow_token: 'abc' });
});

test('list reply accepts the documented singleSelectReply shape', async () => {
    const content = await build({
        listReply: {
            title: 'Tea',
            listType: 1,
            singleSelectReply: { selectedRowId: 'tea' }
        }
    });
    assert.equal(content.listResponseMessage.singleSelectReply.selectedRowId, 'tea');
});

test('get biz node stays undefined for plain messages', () => {
    assert.equal(getBizNodeForMessage({ conversation: 'hi' }), undefined);
    assert.equal(getBizNodeForMessage(null), undefined);
    assert.equal(getBizNodeForMessage({ ephemeralMessage: { message: { buttonsMessage: { buttons: [] } } } }), undefined);
});

test('get interactive response reads every reply type', () => {
    const quoted = { contextInfo: { stanzaId: 'STANZA', participant: '111@s.whatsapp.net' } };
    assert.deepEqual(
        getInteractiveResponse({ key: {}, message: { buttonsResponseMessage: { selectedButtonId: 'yes', selectedDisplayText: 'Yes', ...quoted } } }),
        { type: 'buttons', id: 'yes', text: 'Yes', quotedId: 'STANZA', quotedParticipant: '111@s.whatsapp.net' }
    );
    assert.deepEqual(
        getInteractiveResponse({ templateButtonReplyMessage: { selectedId: 'size_l', selectedDisplayText: 'Large', selectedIndex: 1, selectedCarouselCardIndex: 2, ...quoted } }),
        {
            type: 'template',
            id: 'size_l',
            text: 'Large',
            index: 1,
            carouselCardIndex: 2,
            quotedId: 'STANZA',
            quotedParticipant: '111@s.whatsapp.net'
        }
    );
    assert.deepEqual(
        getInteractiveResponse({ ephemeralMessage: { message: { listResponseMessage: { title: 'Tea', description: 'Black tea', singleSelectReply: { selectedRowId: 'tea' } } } } }),
        { type: 'list', id: 'tea', title: 'Tea', description: 'Black tea', quotedId: undefined, quotedParticipant: undefined }
    );
    const flow = getInteractiveResponse({
        message: {
            interactiveResponseMessage: {
                body: { text: 'Sent' },
                nativeFlowResponseMessage: { name: 'galaxy_message', paramsJson: '{"id":"abc"}', version: 1 },
                ...quoted
            }
        }
    });
    assert.equal(flow.type, 'native_flow');
    assert.equal(flow.name, 'galaxy_message');
    assert.equal(flow.id, 'abc');
    assert.deepEqual(flow.params, { id: 'abc' });
    assert.equal(flow.text, 'Sent');
    assert.equal(getInteractiveResponse({ message: { conversation: 'hi' } }), undefined);
    assert.equal(getInteractiveResponse(null), undefined);
});

test('malformed native flow params do not throw', () => {
    const res = getInteractiveResponse({
        interactiveResponseMessage: {
            body: { text: '' },
            nativeFlowResponseMessage: { name: 'x', paramsJson: '{not json' }
        }
    });
    assert.equal(res.type, 'native_flow');
    assert.equal(res.params, undefined);
});

test('cta_copy aiFlow dibangun sebagai interactive native flow', async () => {
    const content = await build({
        interactive: {
            body: 'Gunakan kode berikut',
            footer: 'Elaina Baileys',
            aiFlow: { buttons: [{ name: 'cta_copy', display_text: 'Salin kode', copy_code: 'SAVE10' }] }
        }
    });
    assert.ok(!content.botForwardedMessage);
    assert.equal(content.interactiveMessage.body.text, 'Gunakan kode berikut');
    assert.equal(content.interactiveMessage.footer.text, 'Elaina Baileys');
    assert.deepEqual(params(content.interactiveMessage.nativeFlowMessage.buttons[0]), {
        display_text: 'Salin kode',
        copy_code: 'SAVE10'
    });
});

test('cta_copy auto menjadi offer card di HP dan tetap interactive di linked device', async () => {
    const content = await build({
        interactive: {
            body: 'Gunakan kode berikut',
            footer: 'Elaina Baileys',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Salin kode', code: 'SAVE10' }] }
        }
    });
    const phone = patchInteractiveMessageForDevice(content, '6281234567890@s.whatsapp.net');
    assert.deepEqual(phone.interactiveMessage.nativeFlowMessage.buttons, []);
    assert.deepEqual(JSON.parse(phone.interactiveMessage.nativeFlowMessage.messageParamsJson), {
        limited_time_offer: { text: 'Salin kode', url: '', copy_code: 'SAVE10' }
    });
    assert.equal(phone.interactiveMessage.body.text, 'Gunakan kode berikut');
    const linked = patchInteractiveMessageForDevice(content, '6281234567890:2@s.whatsapp.net');
    assert.equal(linked, content);
    const linkedOffer = patchInteractiveMessageForDevice(phone, '6281234567890:2@s.whatsapp.net');
    assert.equal(linkedOffer.interactiveMessage.nativeFlowMessage.messageParamsJson, undefined);
    assert.deepEqual(params(linkedOffer.interactiveMessage.nativeFlowMessage.buttons[0]), {
        display_text: 'Salin kode: SAVE10',
        copy_code: 'SAVE10'
    });
});

test('cta_copy auto dengan header media dibungkus untuk HP', async () => {
    const content = await build({
        interactive: {
            header: { location: { degreesLatitude: 0, degreesLongitude: 0 } },
            body: 'Gunakan kode berikut',
            nativeFlow: { buttons: [{ type: 'cta_copy', text: 'Salin kode', code: 'SAVE10' }] }
        }
    });
    const phone = patchInteractiveMessageForDevice(content, '6281234567890@s.whatsapp.net');
    assert.equal(phone.documentWithCaptionMessage.message.interactiveMessage.body.text, 'Gunakan kode berikut');
    assert.equal(patchInteractiveMessageForDevice(content, '6281234567890:2@s.whatsapp.net'), content);
});

test('copyButtonFormat interactive offer dan wrapped', async () => {
    const make = copyButtonFormat => build({
        interactive: {
            body: 'Gunakan kode berikut',
            nativeFlow: {
                copyButtonFormat,
                buttons: [{ type: 'cta_copy', text: 'Salin kode', code: 'SAVE10' }]
            }
        }
    });
    const interactive = await make('interactive');
    assert.equal(patchInteractiveMessageForDevice(interactive, '6281234567890@s.whatsapp.net'), interactive);
    const offer = await make('offer');
    assert.deepEqual(offer.interactiveMessage.nativeFlowMessage.buttons, []);
    assert.equal(patchInteractiveMessageForDevice(offer, '6281234567890:2@s.whatsapp.net'), offer);
    const wrapped = await make('wrapped');
    assert.equal(wrapped.documentWithCaptionMessage.message.interactiveMessage.body.text, 'Gunakan kode berikut');
});

test('limitedTimeOffer digabung ke messageParamsJson', async () => {
    const content = await build({
        interactive: {
            body: 'Promo',
            nativeFlow: {
                buttons: [{ type: 'cta_url', text: 'Buka', url: 'https://example.com' }],
                messageParamsJson: JSON.stringify({ bottom_sheet: { list_title: 'Menu' } }),
                limitedTimeOffer: { text: 'Salin kode', copyCode: 'SAVE10', expirationTime: 123456789 }
            }
        }
    });
    assert.deepEqual(JSON.parse(content.interactiveMessage.nativeFlowMessage.messageParamsJson), {
        bottom_sheet: { list_title: 'Menu' },
        limited_time_offer: { text: 'Salin kode', url: '', copy_code: 'SAVE10', expiration_time: 123456789 }
    });
});

test('rich response content dibungkus botForwardedMessage untuk sendMessage', async () => {
    const rich = { messageType: 1, submessages: [{ messageType: 2, messageText: 'halo' }] };
    assert.deepEqual((await build({ richResponseMessage: rich })).botForwardedMessage, {
        message: { richResponseMessage: rich }
    });
    assert.deepEqual((await build({ aiRich: rich })).botForwardedMessage, {
        message: { richResponseMessage: rich }
    });
    assert.deepEqual((await build({ genAI: { richResponseMessage: rich } })).botForwardedMessage, {
        message: { richResponseMessage: rich }
    });
});

test('form_message memakai nama flow tanpa v', () => {
    const biz = getBizNodeForMessage({
        interactiveMessage: { nativeFlowMessage: { buttons: [{ name: 'form_message' }] } }
    });
    assert.deepEqual(biz.attrs, {});
    assert.deepEqual(biz.content[0].content[0], { tag: 'native_flow', attrs: { name: 'form_message' } });
});

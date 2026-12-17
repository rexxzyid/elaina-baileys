import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseArgoAdminCapabilities, parseArgoNewsletterMetadata } from '../src/Socket/mex.js';

const payload = Buffer.from('04f001494e53494748545341444d494e5f434f4e544558545f434152445f315155455354494f4e5f524553504f4e53455f4c494b455341444d494e5f4e4f54494649434154494f4e5350484f544f5f504f4c4c5350494e4e45445f4d455353414745535155455354494f4e535155495a5448524541445f4d454e553a313230333633343130313534363036373935406e6577736c65747465721e00001210282e26161e1208163a0303', 'hex');

test('argo admin capabilities decodes string blocks and core labels', () => {
    assert.deepEqual(parseArgoAdminCapabilities(payload, '9801384413216421', 'xwa2_newsletter_admin'), {
        data: {
            xwa2_newsletter_admin: {
                capabilities: ['INSIGHTS', 'ADMIN_CONTEXT_CARD_1', 'QUESTION_RESPONSE_LIKES', 'ADMIN_NOTIFICATIONS', 'PHOTO_POLLS', 'PINNED_MESSAGES', 'QUESTIONS', 'QUIZ', 'THREAD_MENU'],
                id: '120363410154606795@newsletter'
            }
        }
    });
});

test('argo admin capabilities rejects truncated payload', () => {
    assert.throws(() => parseArgoAdminCapabilities(payload.subarray(0, 20), '9801384413216421', 'xwa2_newsletter_admin'), /Argo MEX/);
});

test('argo newsletter metadata extracts channel id', () => {
    assert.deepEqual(parseArgoNewsletterMetadata(payload, '27456920720571478', 'xwa2_newsletter'), {
        data: { xwa2_newsletter: { id: '120363410154606795@newsletter' } }
    });
});

test('argo newsletter metadata rejects payload without channel id', () => {
    assert.throws(() => parseArgoNewsletterMetadata(Buffer.from('no channel here'), '27456920720571478', 'xwa2_newsletter'), /Argo MEX/);
});

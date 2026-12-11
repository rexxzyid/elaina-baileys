import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '../WAProto/index.js';
import { getMediaVariant, getMediaVariants } from '../src/messages/media-variants.js';

const jid = '123@s.whatsapp.net';
const key = id => ({ remoteJid: jid, fromMe: false, id });
const media = (id, type, paired) => ({
    key: key(id),
    message: {
        [type]: {
            url: `https://example.test/${id}`,
            contextInfo: paired === undefined ? undefined : { pairedMediaType: paired }
        }
    }
});
const associated = (message, parent, associationType) => {
    message.message.messageContextInfo = { messageAssociation: { associationType, parentMessageKey: key(parent) } };
    return message;
};

test('groups an HD image child with its parent and picks the child as best', () => {
    const parent = media('parent', 'imageMessage', proto.ContextInfo.PairedMediaType.SD_IMAGE_PARENT);
    const child = associated(
        media('child', 'imageMessage', proto.ContextInfo.PairedMediaType.HD_IMAGE_CHILD),
        'parent',
        proto.MessageAssociation.AssociationType.HD_IMAGE_DUAL_UPLOAD
    );

    const groups = getMediaVariants([parent, child]);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].parent, parent);
    assert.equal(groups[0].variants.length, 2);
    assert.equal(groups[0].best.message, child);
    assert.equal(groups[0].best.quality, 'hd');

    assert.equal(getMediaVariant(parent, [parent, child]), child);
    assert.equal(getMediaVariant(child, [parent, child]), child);
    assert.equal(getMediaVariant(parent, [parent, child], { quality: 'sd' }), parent);
    assert.equal(getMediaVariant(parent, [parent, child], { quality: 'hd' }), child);
});

test('groups a child that arrives before its parent', () => {
    const parent = media('parent', 'videoMessage', proto.ContextInfo.PairedMediaType.SD_VIDEO_PARENT);
    const child = associated(
        media('child', 'videoMessage', proto.ContextInfo.PairedMediaType.HEVC_VIDEO_CHILD),
        'parent',
        proto.MessageAssociation.AssociationType.HEVC_VIDEO_DUAL_UPLOAD
    );

    const groups = getMediaVariants([parent, child]);
    assert.equal(groups[0].best.message, child);
    assert.equal(groups[0].best.quality, 'hevc');
});

test('returns a standalone message unchanged', () => {
    const standalone = media('standalone', 'imageMessage');
    assert.deepEqual(getMediaVariants([standalone]), []);
    assert.equal(getMediaVariant(standalone, [standalone]), standalone);
});

test('does not treat an album child as a quality variant', () => {
    const parent = media('parent', 'imageMessage', proto.ContextInfo.PairedMediaType.SD_IMAGE_PARENT);
    const album = associated(
        media('album', 'imageMessage', proto.ContextInfo.PairedMediaType.HD_IMAGE_CHILD),
        'parent',
        proto.MessageAssociation.AssociationType.MEDIA_ALBUM
    );

    assert.deepEqual(getMediaVariants([parent, album]), []);
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSharableEventCreateInput, buildSharableEventGetInput, buildSharableEventIdInput, buildSharableEventInvitationsInput, buildSharableEventInviteLinkInput, buildSharableEventListInput, buildSharableEventPlaceSearchInput, buildSharableEventReconcileInput, buildSharableEventRsvpInput, buildSharableEventUpdateInput } from '../src/Socket/sharable-events.js';
import { QueryIds } from '../src/Types/Mex.js';

test('sharable event rsvp follows the client mapping', () => {
    assert.deepEqual(buildSharableEventRsvpInput('going'), { rsvp_status: 'GOING', extra_guest_count: 0 });
    assert.deepEqual(buildSharableEventRsvpInput('going_with_guest'), { rsvp_status: 'GOING', extra_guest_count: 1 });
    assert.deepEqual(buildSharableEventRsvpInput('maybe'), { rsvp_status: 'MAYBE' });
    assert.deepEqual(buildSharableEventRsvpInput('not_going'), { rsvp_status: 'NOT_GOING' });
    assert.throws(() => buildSharableEventRsvpInput('unknown'), /unsupported rsvp/);
});

test('sharable event get and id inputs carry optional timestamps', () => {
    assert.deepEqual(buildSharableEventGetInput('evt1'), { event_id: 'evt1' });
    assert.deepEqual(buildSharableEventGetInput('evt1', {
        eventLastUpdatedTsUsec: 10,
        invitationLastUpdatedTsUsec: 20
    }), {
        event_id: 'evt1',
        event_last_updated_ts_usec: 10,
        invitation_last_updated_ts_usec: 20
    });
    assert.deepEqual(buildSharableEventIdInput('evt1'), { event_id: 'evt1' });
    assert.throws(() => buildSharableEventIdInput(''), /requires an event id/);
});

test('sharable event list uses the same window as the client', () => {
    const now = Math.floor(Date.now() / 1000);
    const input = buildSharableEventListInput();
    assert.deepEqual(input.categories, ['UPCOMING', 'PAST', 'SCHEDULED_CALLS']);
    assert.equal(input.page_size, 100);
    assert.ok(Math.abs(input.time_range.start_ts_sec - (now - 720 * 3600)) <= 5);
    assert.ok(Math.abs(input.time_range.end_ts_sec - (now + 365 * 86400)) <= 5);
});

test('sharable event create maps camelCase, coverage and call link', () => {
    const input = buildSharableEventCreateInput({
        name: '  Demo  ',
        startTsSec: 1700000000,
        endTsSec: 1700003600,
        reminderTsSec: 1699999000,
        description: '  hello  ',
        location: { name: 'Cafe', address: 'Jl. Satu', latitude: -6.2, longitude: 106.8 },
        allowPlusOne: true,
        hideInviteeList: true,
        cover: { kind: 'preset', handle: 'preset-1' },
        callLinkMediaType: 'voice',
        callLinkWaitingRoomEnabled: true,
        creationCtx: { orgId: 'org1', chatJid: '1203630@g.us' }
    });
    assert.deepEqual(input, {
        name: 'Demo',
        start_ts_sec: 1700000000,
        max_additional_guests: 1,
        hide_invitee_list: true,
        description: 'hello',
        end_ts_sec: 1700003600,
        reminder_ts_sec: 1699999000,
        location: {
            name: 'Cafe',
            address: 'Jl. Satu',
            web_url: null,
            coordinates: { latitude: -6.2, longitude: 106.8 }
        },
        cover_image_handle: 'preset-1',
        is_preset_image: true,
        call_link_media_type: 'AUDIO',
        call_link_waiting_room_enabled: true,
        creation_ctx: { org_id: 'org1', chat_jid: '1203630@g.us' }
    });
});

test('sharable event create validates required fields', () => {
    assert.throws(() => buildSharableEventCreateInput({ startTsSec: 1 }), /requires a name/);
    assert.throws(() => buildSharableEventCreateInput({ name: 'Demo' }), /requires a start time/);
    assert.throws(() => buildSharableEventCreateInput({ name: 'Demo', startTsSec: 'soon' }), /must be a number/);
});

test('sharable event update sends only provided fields', () => {
    assert.deepEqual(buildSharableEventUpdateInput({
        eventId: 'evt1',
        lastUpdatedTsSec: 1700000000,
        name: 'Renamed',
        clearLocation: true,
        maxAdditionalGuests: 0,
        cover: { kind: 'photo', base64Jpeg: 'AAAA' }
    }), {
        event_id: 'evt1',
        last_updated_ts_sec: 1700000000,
        name: 'Renamed',
        clear_location: true,
        max_additional_guests: 0,
        cover_image_blob: 'AAAA'
    });
    assert.throws(() => buildSharableEventUpdateInput({ eventId: 'evt1' }), /requires lastUpdatedTsSec/);
    assert.throws(() => buildSharableEventUpdateInput({ lastUpdatedTsSec: 1 }), /requires an event id/);
    assert.throws(() => buildSharableEventUpdateInput({ eventId: 'evt1', lastUpdatedTsSec: 1, name: '  ' }), /cannot be empty/);
});

test('sharable event invite, invitation, place and reconcile inputs', () => {
    assert.deepEqual(buildSharableEventInviteLinkInput('evt1', 'Rexx'), { event_id: 'evt1', pushname: 'Rexx' });
    assert.deepEqual(buildSharableEventInvitationsInput('evt1', ['1@lid', '2@lid']), {
        event_id: 'evt1',
        invited_user_lids: ['1@lid', '2@lid']
    });
    assert.deepEqual(buildSharableEventPlaceSearchInput('cafe', { latitude: -6.2, longitude: 106.8 }), {
        center: { latitude: -6.2, longitude: 106.8 },
        query: 'cafe',
        use_case_id: 'WHATSAPP_MESSAGE'
    });
    assert.throws(() => buildSharableEventPlaceSearchInput('  '), /requires a query/);
    assert.throws(() => buildSharableEventPlaceSearchInput('cafe'), /requires center coordinates/);
    assert.deepEqual(buildSharableEventReconcileInput(['evt1', 'evt2']), { event_ids: ['evt1', 'evt2'] });
});

test('sharable event query ids match the bundle', () => {
    assert.equal(QueryIds.SHARABLE_EVENT_GET, '29363136090034427');
    assert.equal(QueryIds.SHARABLE_EVENT_LIST, '30010296588553636');
    assert.equal(QueryIds.SHARABLE_EVENT_CREATE, '29484204027929542');
    assert.equal(QueryIds.SHARABLE_EVENT_UPDATE, '40284114741201878');
    assert.equal(QueryIds.SHARABLE_EVENT_DELETE, '28495617843470831');
    assert.equal(QueryIds.SHARABLE_EVENT_LEAVE, '40086372971011214');
    assert.equal(QueryIds.SHARABLE_EVENT_JOIN_VIA_LINK, '29516190414667747');
    assert.equal(QueryIds.SHARABLE_EVENT_UPDATE_RSVP, '29227982660226602');
    assert.equal(QueryIds.SHARABLE_EVENT_ADD_INVITATIONS, '29676492058651227');
    assert.equal(QueryIds.SHARABLE_EVENT_RECONCILE, '26914147061616374');
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { Boom } from '@hapi/boom';

const RSVP_STATUS = {
    going: 'GOING',
    going_with_guest: 'GOING',
    goingWithGuest: 'GOING',
    maybe: 'MAYBE',
    not_going: 'NOT_GOING',
    notGoing: 'NOT_GOING'
};

const EVENT_CATEGORIES = ['UPCOMING', 'PAST', 'SCHEDULED_CALLS'];

const requireEventId = eventId => {
    const value = String(eventId ?? '').trim();
    if (!value) {
        throw new Boom('sharable event requires an event id', { statusCode: 400 });
    }
    return value;
};

const toSeconds = value => {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    const seconds = Number(value);
    if (!Number.isFinite(seconds)) {
        throw new Boom('sharable event time must be a number', { statusCode: 400, data: { value } });
    }
    return Math.floor(seconds);
};

const normalizeCallMedia = value => {
    if (value === undefined || value === null) {
        return undefined;
    }
    const media = String(value).toLowerCase();
    return media === 'audio' || media === 'voice' || media === 'audio_voice' ? 'AUDIO' : 'VIDEO';
};

const normalizeLocation = location => {
    if (!location || typeof location !== 'object') {
        return undefined;
    }
    const latitude = location.latitude ?? location.lat ?? location.coordinates?.latitude;
    const longitude = location.longitude ?? location.lng ?? location.coordinates?.longitude;
    return {
        name: location.name ?? null,
        address: location.address ?? null,
        web_url: location.webUrl ?? location.web_url ?? null,
        coordinates: latitude === undefined || longitude === undefined
            ? null
            : { latitude: Number(latitude), longitude: Number(longitude) }
    };
};

const applyCover = (target, input) => {
    const cover = input.cover;
    if (cover) {
        if (cover.kind === 'preset' && cover.handle) {
            target.cover_image_handle = cover.handle;
            target.is_preset_image = true;
        }
        else if (cover.kind === 'photo' && cover.base64Jpeg) {
            target.cover_image_blob = cover.base64Jpeg;
        }
        return;
    }
    const handle = input.coverImageHandle ?? input.cover_image_handle;
    if (handle) {
        target.cover_image_handle = handle;
        target.is_preset_image = input.isPresetImage ?? input.is_preset_image ?? true;
    }
    const blob = input.coverImageBlob ?? input.cover_image_blob;
    if (blob) {
        target.cover_image_blob = blob;
    }
};

const applyCallLink = (target, input) => {
    const media = input.callLinkMediaType ?? input.call_link_media_type ?? input.callLink?.mediaType;
    if (media !== undefined) {
        target.call_link_media_type = normalizeCallMedia(media);
    }
    const waiting = input.callLinkWaitingRoomEnabled ?? input.call_link_waiting_room_enabled ?? input.callLink?.requireApproval;
    if (waiting !== undefined) {
        target.call_link_waiting_room_enabled = Boolean(waiting);
    }
};

const applyEventFields = (target, input, nullWhenEmpty = true) => {
    const description = input.description === undefined ? undefined : String(input.description).trim();
    if (description !== undefined && (description !== '' || nullWhenEmpty)) {
        target.description = description === '' ? null : description;
    }
    const end = toSeconds(input.endTsSec ?? input.end_ts_sec);
    if (end !== undefined) {
        target.end_ts_sec = end;
    }
    const reminder = toSeconds(input.reminderTsSec ?? input.reminder_ts_sec);
    if (reminder !== undefined) {
        target.reminder_ts_sec = reminder;
    }
    if (input.clearLocation ?? input.clear_location) {
        target.clear_location = true;
    }
    else {
        const location = normalizeLocation(input.location);
        if (location) {
            target.location = location;
        }
    }
    const guests = input.allowPlusOne ?? input.maxAdditionalGuests ?? input.max_additional_guests;
    if (guests !== undefined) {
        target.max_additional_guests = guests ? 1 : 0;
    }
    if (input.hideInviteeList !== undefined || input.hide_invitee_list !== undefined) {
        target.hide_invitee_list = Boolean(input.hideInviteeList ?? input.hide_invitee_list);
    }
    applyCover(target, input);
    applyCallLink(target, input);
    return target;
};

export const buildSharableEventRsvpInput = (rsvp = 'going', extraGuestCount) => {
    const status = RSVP_STATUS[rsvp];
    if (!status) {
        throw new Boom('unsupported rsvp status', { statusCode: 400, data: { rsvp } });
    }
    const input = { rsvp_status: status };
    if (rsvp === 'going' || rsvp === 'going_with_guest' || rsvp === 'goingWithGuest') {
        input.extra_guest_count = rsvp === 'going' ? 0 : Number(extraGuestCount ?? 1);
    }
    return input;
};

export const buildSharableEventIdInput = eventId => ({ event_id: requireEventId(eventId) });

export const buildSharableEventGetInput = (eventId, options = {}) => {    const input = { event_id: requireEventId(eventId) };
    if (options.eventLastUpdatedTsUsec !== undefined) {
        input.event_last_updated_ts_usec = options.eventLastUpdatedTsUsec;
    }
    if (options.invitationLastUpdatedTsUsec !== undefined) {
        input.invitation_last_updated_ts_usec = options.invitationLastUpdatedTsUsec;
    }
    return input;
};

export const buildSharableEventListInput = ({ categories, pageSize, startTsSec, endTsSec } = {}) => {
    const now = Math.floor(Date.now() / 1000);
    const selected = Array.isArray(categories) && categories.length ? categories : EVENT_CATEGORIES;
    return {
        categories: selected,
        page_size: pageSize ?? 100,
        time_range: {
            start_ts_sec: startTsSec ?? now - 720 * 60 * 60,
            end_ts_sec: endTsSec ?? now + 365 * 24 * 60 * 60
        }
    };
};

export const buildSharableEventCreateInput = (input = {}) => {
    const name = String(input.name ?? '').trim();
    if (!name) {
        throw new Boom('sharable event requires a name', { statusCode: 400 });
    }
    const start = toSeconds(input.startTsSec ?? input.start_ts_sec);
    if (start === undefined) {
        throw new Boom('sharable event requires a start time', { statusCode: 400 });
    }
    const target = {
        name,
        start_ts_sec: start,
        max_additional_guests: (input.allowPlusOne ?? input.maxAdditionalGuests ?? input.max_additional_guests) ? 1 : 0,
        hide_invitee_list: Boolean(input.hideInviteeList ?? input.hide_invitee_list ?? false)
    };
    applyEventFields(target, input, false);
    const ctx = input.creationCtx ?? input.creation_ctx;
    if (ctx && (ctx.orgId ?? ctx.org_id ?? ctx.chatJid ?? ctx.chat_jid)) {
        target.creation_ctx = {
            org_id: ctx.orgId ?? ctx.org_id ?? null,
            chat_jid: ctx.chatJid ?? ctx.chat_jid ?? null
        };
    }
    return target;
};

export const buildSharableEventUpdateInput = (input = {}) => {
    const target = {
        event_id: requireEventId(input.eventId ?? input.event_id),
        last_updated_ts_sec: toSeconds(input.lastUpdatedTsSec ?? input.last_updated_ts_sec)
    };
    if (target.last_updated_ts_sec === undefined) {
        throw new Boom('sharable event update requires lastUpdatedTsSec', { statusCode: 400 });
    }
    const name = input.name === undefined ? undefined : String(input.name).trim();
    if (name !== undefined) {
        if (!name) {
            throw new Boom('sharable event name cannot be empty', { statusCode: 400 });
        }
        target.name = name;
    }
    const start = toSeconds(input.startTsSec ?? input.start_ts_sec);
    if (start !== undefined) {
        target.start_ts_sec = start;
    }
    return applyEventFields(target, input);
};

export const buildSharableEventInviteLinkInput = (eventId, pushname = '') => ({
    event_id: requireEventId(eventId),
    pushname
});

export const buildSharableEventInvitationsInput = (eventId, userIds = []) => ({
    event_id: requireEventId(eventId),
    invited_user_lids: (Array.isArray(userIds) ? userIds : [userIds]).map(user => String(user))
});

export const buildSharableEventPlaceSearchInput = (query, center = {}) => {
    const value = String(query ?? '').trim();
    if (!value) {
        throw new Boom('place search requires a query', { statusCode: 400 });
    }
    const latitude = Number(center.latitude ?? center.lat);
    const longitude = Number(center.longitude ?? center.lng);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw new Boom('place search requires center coordinates', { statusCode: 400, data: { center } });
    }
    return {
        center: { latitude, longitude },
        query: value,
        use_case_id: 'WHATSAPP_MESSAGE'
    };
};

export const buildSharableEventReconcileInput = eventIds => ({
    event_ids: (Array.isArray(eventIds) ? eventIds : [eventIds]).map(eventId => requireEventId(eventId))
});

/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export const NATIVE_FLOW_NAMES = Object.freeze([
    'booking_confirmation',
    'order_details',
    'order_status',
    'payment_status',
    'payment_method',
    'payment_reminder',
    'message_with_link',
    'message_with_link_status',
    'quick_reply',
    'cta_call',
    'cta_url',
    'cta_catalog',
    'catalog_message',
    'payment_info',
    'cta_copy',
    'mixed',
    'galaxy_message',
    'cta_app',
    'call_permission_request',
    'payment_request',
    'api_signup',
    'inapp_signup',
    'form_message',
    'menu_options',
    'a2ui_reply_action',
    'account_authentication_request',
    'address_message',
    'mpm',
    'split_payment',
    'offer_payment_account',
    'br_payment_state',
    'cta_reminder',
    'cta_app_link',
    'cta_pix_code_copy',
    'review_and_pay_v2',
    'send_payment',
    'landline_call',
    'video_call',
    'voice_call',
    'view_product',
    'appointment',
    'agent_api_key',
    'psi_nux_opt_in',
    'psi_tos_opt_in',
    'psi_opt_outs',
    'request_contact_info',
    'otp',
    'payment_key_info',
    'wa_payment_fbpin_reset',
    'payments_care_csat',
    'wa_payment_learn_more',
    'offsite_card_pay',
    'location_request_message',
    'ctwa_lightweight_conversation_feedback'
])

const BUTTON_NAME_TO_FLOW = Object.freeze({
    review_and_pay: 'order_details',
    payment_info: 'payment_info',
    review_order: 'order_status',
    order_status: 'order_status',
    payment_status: 'payment_status',
    payment_method: 'payment_method',
    open_webview: 'message_with_link',
    message_with_link_status: 'message_with_link_status',
    cta_url: 'cta_url',
    cta_call: 'cta_call',
    quick_reply: 'quick_reply',
    catalog_message: 'catalog_message',
    cta_catalog: 'cta_catalog',
    cta_copy: 'cta_copy',
    galaxy_message: 'galaxy_message',
    payment_reminder: 'payment_reminder',
    booking_confirmation: 'booking_confirmation',
    call_permission_request: 'call_permission_request',
    payment_request: 'payment_request',
    api_signup: 'api_signup',
    inapp_signup: 'inapp_signup',
    cta_app: 'cta_app',
    form_message: 'form_message',
    account_authentication_request: 'account_authentication_request',
    address_message: 'address_message',
    mpm: 'mpm',
    split_payment: 'split_payment',
    cta_catalog: 'cta_catalog',
    send_location: 'send_location',
    call_permission_request: 'call_permission_request',
    wa_payment_transaction_details: 'wa_payment_transaction_details',
    automated_greeting_message_view_catalog: 'automated_greeting_message_view_catalog',
    booking_status: 'booking_confirmation',
    menu_options: 'menu_options',
    a2ui_reply_action: 'a2ui_reply_action',
    offer_payment_account: 'offer_payment_account',
    br_payment_state: 'br_payment_state',
    cta_reminder: 'cta_reminder',
    cta_app_link: 'cta_app_link',
    cta_pix_code_copy: 'cta_pix_code_copy',
    review_and_pay_v2: 'review_and_pay_v2',
    send_payment: 'send_payment',
    landline_call: 'landline_call',
    video_call: 'video_call',
    voice_call: 'voice_call',
    view_product: 'view_product',
    appointment: 'appointment',
    agent_api_key: 'agent_api_key',
    psi_nux_opt_in: 'psi_nux_opt_in',
    psi_tos_opt_in: 'psi_tos_opt_in',
    psi_opt_outs: 'psi_opt_outs',
    request_contact_info: 'request_contact_info',
    otp: 'otp',
    payment_key_info: 'payment_key_info',
    wa_payment_fbpin_reset: 'wa_payment_fbpin_reset',
    payments_care_csat: 'payments_care_csat',
    wa_payment_learn_more: 'wa_payment_learn_more',
    offsite_card_pay: 'offsite_card_pay',
    location_request_message: 'location_request_message',
    ctwa_lightweight_conversation_feedback: 'ctwa_lightweight_conversation_feedback'
})

export const WEB_SUPPORTED_INTERACTIVE_FLOWS = Object.freeze([
    'quick_reply',
    'cta_call',
    'cta_url',
    'cta_catalog',
    'catalog_message',
    'cta_copy',
    'galaxy_message',
    'order_status',
    'payment_reminder',
    'booking_confirmation',
    'payment_request',
    'api_signup',
    'inapp_signup',
    'cta_app',
    'form_message'
])

export const NATIVE_FLOW_BUTTON_LIMIT = Object.freeze({
    quickReply: 10,
    other: 3
})

export const IN_THREAD_AUTH_STATUS = Object.freeze({
    VERIFIED: 'VERIFIED',
    VERIFICATION_FAILED: 'VERIFICATION_FAILED',
    INTERACTION_CANCELED: 'INTERACTION_CANCELED',
    UNSUPPORTED: 'UNSUPPORTED'
})

const IN_THREAD_AUTH_STATUSES = Object.freeze(Object.values(IN_THREAD_AUTH_STATUS))

export const accountAuthenticationRequest = ({ businessId, ttlMinutes } = {}) => {
    if (typeof businessId !== 'string' || businessId.trim() === '') {
        throw new TypeError('accountAuthenticationRequest requires a businessId')
    }
    if (!Number.isInteger(ttlMinutes) || ttlMinutes <= 0) {
        throw new TypeError('accountAuthenticationRequest requires a positive ttlMinutes integer')
    }
    return {
        account_authentication_request: {
            business_id: businessId,
            ttl_minutes: ttlMinutes
        }
    }
}

export const accountAuthenticationResponse = ({ businessScopedPasskeyHash, status } = {}) => {
    if (typeof businessScopedPasskeyHash !== 'string' || businessScopedPasskeyHash.trim() === '') {
        throw new TypeError('accountAuthenticationResponse requires a businessScopedPasskeyHash')
    }
    if (!IN_THREAD_AUTH_STATUSES.includes(status)) {
        throw new TypeError('accountAuthenticationResponse status must be one of ' + IN_THREAD_AUTH_STATUSES.join(', '))
    }
    return {
        account_authentication_request: {
            business_scoped_passkey_hash: businessScopedPasskeyHash,
            status
        }
    }
}

const wireButtonParams = (options = {}) => {
    if (options === null || typeof options !== 'object' || Array.isArray(options)) {
        throw new TypeError('native flow button params must be an object')
    }
    const params = {}
    for (const [key, value] of Object.entries(options)) {
        if (value === undefined) continue
        const wireKey = key.includes('_') ? key : key.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase())
        params[wireKey] = value
    }
    if (Object.hasOwn(params, 'text') && !Object.hasOwn(params, 'display_text')) {
        params.display_text = params.text
        delete params.text
    }
    return params
}

export const nativeFlowButton = (name, params = {}) => {
    if (typeof name !== 'string' || (!NATIVE_FLOW_NAMES.includes(name) && !Object.hasOwn(BUTTON_NAME_TO_FLOW, name))) {
        throw new TypeError('unknown native flow button: ' + name)
    }
    if (typeof params === 'string') {
        return { name, buttonParamsJson: params }
    }
    return { name, buttonParamsJson: JSON.stringify(wireButtonParams(params)) }
}

export const ctaReminderButton = (params = {}) => nativeFlowButton('cta_reminder', params)
export const ctaAppLinkButton = (params = {}) => nativeFlowButton('cta_app_link', params)
export const ctaPixCodeCopyButton = (params = {}) => nativeFlowButton('cta_pix_code_copy', params)
export const reviewAndPayV2Button = (params = {}) => nativeFlowButton('review_and_pay_v2', params)
export const sendPaymentButton = (params = {}) => nativeFlowButton('send_payment', params)
export const landlineCallButton = (params = {}) => nativeFlowButton('landline_call', params)
export const videoCallButton = (params = {}) => nativeFlowButton('video_call', params)
export const voiceCallButton = (params = {}) => nativeFlowButton('voice_call', params)
export const viewProductButton = (params = {}) => nativeFlowButton('view_product', params)
export const appointmentButton = (params = {}) => nativeFlowButton('appointment', params)
export const agentApiKeyButton = (params = {}) => nativeFlowButton('agent_api_key', params)
export const psiNuxOptInButton = (params = {}) => nativeFlowButton('psi_nux_opt_in', params)
export const psiTosOptInButton = (params = {}) => nativeFlowButton('psi_tos_opt_in', params)
export const psiOptOutsButton = (params = {}) => nativeFlowButton('psi_opt_outs', params)
export const requestContactInfoButton = (params = {}) => nativeFlowButton('request_contact_info', params)
export const otpButton = (params = {}) => nativeFlowButton('otp', params)
export const paymentKeyInfoButton = (params = {}) => nativeFlowButton('payment_key_info', params)
export const waPaymentFbpinResetButton = (params = {}) => nativeFlowButton('wa_payment_fbpin_reset', params)
export const paymentsCareCsatButton = (params = {}) => nativeFlowButton('payments_care_csat', params)
export const waPaymentLearnMoreButton = (params = {}) => nativeFlowButton('wa_payment_learn_more', params)
export const offsiteCardPayButton = (params = {}) => nativeFlowButton('offsite_card_pay', params)
export const locationRequestMessageButton = (params = {}) => nativeFlowButton('location_request_message', params)
export const ctwaLightweightConversationFeedbackButton = (params = {}) => nativeFlowButton('ctwa_lightweight_conversation_feedback', params)

export const getNativeFlowNameByButtonName = (name) => Object.hasOwn(BUTTON_NAME_TO_FLOW, name) ? BUTTON_NAME_TO_FLOW[name] : undefined

export const isWebSupportedButtonName = (name) => {
    const flow = getNativeFlowNameByButtonName(name)
    return flow !== undefined && WEB_SUPPORTED_INTERACTIVE_FLOWS.includes(flow)
}

export const checkNativeFlowButtons = (buttons) => {
    const list = (Array.isArray(buttons) ? buttons : []).map(button => (typeof button === 'string' ? { name: button } : button))
    const problems = []

    if (!list.length) {
        return { ok: true, limit: NATIVE_FLOW_BUTTON_LIMIT.other, problems, unsupported: [] }
    }

    const firstIsQuickReply = list[0]?.name === 'quick_reply'
    const limit = firstIsQuickReply ? NATIVE_FLOW_BUTTON_LIMIT.quickReply : NATIVE_FLOW_BUTTON_LIMIT.other

    if (list.length > limit) {
        problems.push(`WhatsApp Web renders at most ${limit} buttons when the first one is ${firstIsQuickReply ? 'quick_reply' : 'not quick_reply'}, got ${list.length}`)
    }

    const unsupported = [...new Set(list.map(button => button?.name).filter(name => !isWebSupportedButtonName(name)))]
    for (const name of unsupported) {
        problems.push(`"${name}" is not a native flow WhatsApp Web or iOS can render, only Android shows it`)
    }

    const mixesKinds = list.slice(1).some(button => (button?.name === 'quick_reply') !== firstIsQuickReply)
    if (mixesKinds) {
        problems.push('quick_reply buttons cannot be mixed with other button types in one message')
    }

    return { ok: problems.length === 0, limit, problems, unsupported }
}

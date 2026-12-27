export declare const NATIVE_FLOW_NAMES: readonly string[]
export declare const WEB_SUPPORTED_INTERACTIVE_FLOWS: readonly string[]
export declare const NATIVE_FLOW_BUTTON_LIMIT: Readonly<{ quickReply: number; other: number }>
export declare const IN_THREAD_AUTH_STATUS: Readonly<{
    VERIFIED: 'VERIFIED'
    VERIFICATION_FAILED: 'VERIFICATION_FAILED'
    INTERACTION_CANCELED: 'INTERACTION_CANCELED'
    UNSUPPORTED: 'UNSUPPORTED'
}>
export declare function accountAuthenticationRequest(request: { businessId: string; ttlMinutes: number }): {
    account_authentication_request: { business_id: string; ttl_minutes: number }
}
export declare function accountAuthenticationResponse(response: {
    businessScopedPasskeyHash: string
    status: 'VERIFIED' | 'VERIFICATION_FAILED' | 'INTERACTION_CANCELED' | 'UNSUPPORTED'
}): {
    account_authentication_request: { business_scoped_passkey_hash: string; status: string }
}
export declare interface NativeFlowButton {
    name: string
    buttonParamsJson: string
}
export declare function nativeFlowButton(name: string, params?: Record<string, any> | string): NativeFlowButton
export declare function ctaReminderButton(params?: Record<string, any>): NativeFlowButton
export declare function ctaAppLinkButton(params?: Record<string, any>): NativeFlowButton
export declare function ctaPixCodeCopyButton(params?: Record<string, any>): NativeFlowButton
export declare function reviewAndPayV2Button(params?: Record<string, any>): NativeFlowButton
export declare function sendPaymentButton(params?: Record<string, any>): NativeFlowButton
export declare function landlineCallButton(params?: Record<string, any>): NativeFlowButton
export declare function videoCallButton(params?: Record<string, any>): NativeFlowButton
export declare function voiceCallButton(params?: Record<string, any>): NativeFlowButton
export declare function viewProductButton(params?: Record<string, any>): NativeFlowButton
export declare function appointmentButton(params?: Record<string, any>): NativeFlowButton
export declare function agentApiKeyButton(params?: Record<string, any>): NativeFlowButton
export declare function psiNuxOptInButton(params?: Record<string, any>): NativeFlowButton
export declare function psiTosOptInButton(params?: Record<string, any>): NativeFlowButton
export declare function psiOptOutsButton(params?: Record<string, any>): NativeFlowButton
export declare function requestContactInfoButton(params?: Record<string, any>): NativeFlowButton
export declare function otpButton(params?: Record<string, any>): NativeFlowButton
export declare function paymentKeyInfoButton(params?: Record<string, any>): NativeFlowButton
export declare function waPaymentFbpinResetButton(params?: Record<string, any>): NativeFlowButton
export declare function paymentsCareCsatButton(params?: Record<string, any>): NativeFlowButton
export declare function waPaymentLearnMoreButton(params?: Record<string, any>): NativeFlowButton
export declare function offsiteCardPayButton(params?: Record<string, any>): NativeFlowButton
export declare function locationRequestMessageButton(params?: Record<string, any>): NativeFlowButton
export declare function ctwaLightweightConversationFeedbackButton(params?: Record<string, any>): NativeFlowButton
export declare function getNativeFlowNameByButtonName(name: string): string | undefined
export declare function isWebSupportedButtonName(name: string): boolean
export declare function checkNativeFlowButtons(buttons: ({ name?: string } | string)[]): {
    ok: boolean
    limit: number
    problems: string[]
    unsupported: string[]
}

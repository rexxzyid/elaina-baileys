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
export declare function getNativeFlowNameByButtonName(name: string): string | undefined
export declare function isWebSupportedButtonName(name: string): boolean
export declare function checkNativeFlowButtons(buttons: ({ name?: string } | string)[]): {
    ok: boolean
    limit: number
    problems: string[]
    unsupported: string[]
}
